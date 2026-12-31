// preview-worker/src/app-runtime.ts
//
// AppRuntime Durable Object — one instance per deployed app.
// Handles background job scheduling via DO alarms and on-demand job triggers.
//
// Assumptions:
// - Each app is identified by its taskId (used as DO name via idFromName).
// - _runtime.json is stored at `{taskId}/_runtime.json` in R2.
// - Job runs are logged to a per-app D1 table `{appId}_job_runs` (created on demand).
// - Daily execution cap is 200 runs per app to prevent runaway billing.
// - Cron parsing is approximate: we find the next occurrence from now for simple expressions.

interface Env {
  BUCKET: R2Bucket;
  DB: D1Database;
  APP_RUNTIME: DurableObjectNamespace;
  RESEND_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
}

// ---- New M9 job schema ----

export interface AgentJobStep {
  type: 'db_query' | 'db_insert' | 'db_update' | 'llm' | 'email' | 'slack' | 'webhook' | 'external_api' | 'image_generate';
  // db_*
  table?: string;
  filter?: string;
  data?: unknown;
  // llm
  model?: string;
  prompt?: string;
  output?: string;
  // email
  to?: string;
  from?: string;
  subject?: string;
  body?: string;
  // slack
  webhook_url?: string;
  message?: string;
  // webhook / external_api
  url?: string;
  method?: string;
  headers?: Record<string, string>;
  api_key?: string;
}

export interface AgentJob {
  id: string;
  label: string;
  schedule: string; // cron expression e.g. "0 9 * * 1"
  enabled: boolean;
  disabled?: boolean; // alias — disabled:true means NOT enabled
  steps: AgentJobStep[];
}

export interface RuntimeConfig {
  version?: number;
  appId?: string;
  jobs?: AgentJob[];
  // Legacy fields preserved for backward compat:
  llm?: unknown;
  email?: unknown;
  externalApis?: unknown;
  realtime?: unknown;
}

// ---- Cron helpers ----

/**
 * Parse a simple 5-field cron expression and return ms until next run from now.
 * Supports: numeric values and '*' for minute, hour, dom, month, dow.
 * Approximation: we advance in 1-minute increments up to 7 days to find next match.
 * If parsing fails, returns 1 hour as fallback.
 */
function nextRunMs(cronExpr: string): number {
  try {
    const fields = cronExpr.trim().split(/\s+/);
    if (fields.length !== 5) return 3600_000;
    const [minF, hourF, , , dowF] = fields;

    const now = new Date();
    // Advance to the next minute boundary
    const candidate = new Date(now);
    candidate.setSeconds(0, 0);
    candidate.setMinutes(candidate.getMinutes() + 1);

    const maxMs = 7 * 24 * 3600_000; // search up to 7 days
    const endTime = candidate.getTime() + maxMs;

    while (candidate.getTime() < endTime) {
      const min = candidate.getUTCMinutes();
      const hour = candidate.getUTCHours();
      const dow = candidate.getUTCDay(); // 0=Sun

      const minOk = minF === '*' || parseInt(minF, 10) === min;
      const hourOk = hourF === '*' || parseInt(hourF, 10) === hour;
      const dowOk = dowF === '*' || parseInt(dowF, 10) === dow;

      if (minOk && hourOk && dowOk) {
        return candidate.getTime() - now.getTime();
      }
      candidate.setMinutes(candidate.getMinutes() + 1);
    }
    return 3600_000;
  } catch {
    return 3600_000;
  }
}

function isCronDue(cronExpr: string, lastRun: string | undefined): boolean {
  if (!lastRun) return true;
  const lastMs = new Date(lastRun).getTime();
  // We consider it due if the interval since lastRun is greater than or equal
  // to the interval nextRunMs would have returned at last-run time.
  // Simple heuristic: the job is due if the next occurrence from lastRun is now or past.
  try {
    const fields = cronExpr.trim().split(/\s+/);
    if (fields.length !== 5) {
      return Date.now() - lastMs >= 3600_000;
    }
    const [minF, hourF, , , dowF] = fields;

    // Search forward from lastRun to find expected next run
    const start = new Date(lastMs);
    start.setSeconds(0, 0);
    start.setMinutes(start.getMinutes() + 1);

    const maxMs = 8 * 24 * 3600_000;
    const endTime = start.getTime() + maxMs;
    const candidate = new Date(start);

    while (candidate.getTime() < endTime) {
      const min = candidate.getUTCMinutes();
      const hour = candidate.getUTCHours();
      const dow = candidate.getUTCDay();

      const minOk = minF === '*' || parseInt(minF, 10) === min;
      const hourOk = hourF === '*' || parseInt(hourF, 10) === hour;
      const dowOk = dowF === '*' || parseInt(dowF, 10) === dow;

      if (minOk && hourOk && dowOk) {
        return candidate.getTime() <= Date.now();
      }
      candidate.setMinutes(candidate.getMinutes() + 1);
    }
    return false;
  } catch {
    return Date.now() - lastMs >= 3600_000;
  }
}

// ---- Interpolation ----

function interpolate(template: string, ctx: Record<string, unknown>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const val = ctx[key];
    if (val === undefined || val === null) return '';
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  });
}

// ---- AppRuntime DO ----

export class AppRuntime {
  state: DurableObjectState;
  env: Env;
  appId = '';
  // Keep legacy WebSocket subscriber map for backward compat
  subscribers: Map<string, Set<WebSocket>> = new Map();

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
  }

  // ---- fetch handler ----

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Legacy /init route — keeps backward compat with existing deploy flow
    if (url.pathname === '/init') {
      const { appId, r2Prefix } = await request.json() as { appId: string; r2Prefix: string };
      this.appId = appId;
      await this.state.storage.put('appId', appId);
      await this.state.storage.put('r2Prefix', r2Prefix);
      const config = await this.loadConfig(r2Prefix || appId);
      if (config?.jobs?.length) {
        const msUntil = Math.min(...config.jobs.filter(j => !j.disabled).map(j => nextRunMs(j.schedule)));
        await this.state.storage.setAlarm(Date.now() + Math.max(60_000, msUntil));
      }
      console.log(`app_runtime_init appId=${appId}`);
      return new Response('OK');
    }

    // M9.1 — GET /runs?jobId=xxx
    if (url.pathname === '/runs' && request.method === 'GET') {
      const jobId = url.searchParams.get('jobId');
      const appId = await this.resolveAppId();
      if (!appId) return new Response(JSON.stringify({ error: 'Not initialized' }), { status: 400 });
      await this.ensureRunsTable(appId);

      let rows: unknown[] = [];
      try {
        const q = jobId
          ? await this.env.DB.prepare(
              `SELECT * FROM "${appId}_job_runs" WHERE job_id = ? ORDER BY started_at DESC LIMIT 20`
            ).bind(jobId).all()
          : await this.env.DB.prepare(
              `SELECT * FROM "${appId}_job_runs" ORDER BY started_at DESC LIMIT 20`
            ).all();
        rows = q.results || [];
      } catch {
        rows = [];
      }
      return new Response(JSON.stringify({ runs: rows }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // M9.1 — POST /trigger?jobId=xxx
    if (url.pathname === '/trigger' && request.method === 'POST') {
      const jobId = url.searchParams.get('jobId');
      const appId = await this.resolveAppId();
      if (!appId) return new Response(JSON.stringify({ error: 'Not initialized' }), { status: 400 });

      const r2Prefix = (await this.state.storage.get<string>('r2Prefix')) || appId;
      const config = await this.loadConfig(r2Prefix);
      if (!config?.jobs) return new Response(JSON.stringify({ error: 'No jobs configured' }), { status: 404 });

      const job = jobId ? config.jobs.find(j => j.id === jobId) : config.jobs[0];
      if (!job) return new Response(JSON.stringify({ error: 'Job not found' }), { status: 404 });

      const result = await this.executeJob(job, appId);
      return new Response(JSON.stringify(result), { headers: { 'Content-Type': 'application/json' } });
    }

    // Legacy /notify route
    if (url.pathname === '/notify' && request.method === 'POST') {
      const { channel, event, data } = await request.json() as {
        channel: string;
        event: string;
        data: unknown;
      };
      this.broadcastToChannel(channel, { event, data });
      return new Response('OK');
    }

    // Legacy WebSocket
    if (url.pathname === '/ws' && request.headers.get('Upgrade') === 'websocket') {
      return this.handleWebSocket(request);
    }

    return new Response('Not found', { status: 404 });
  }

  // ---- alarm handler ----

  async alarm(): Promise<void> {
    const appId = await this.resolveAppId();
    if (!appId) return;

    const r2Prefix = (await this.state.storage.get<string>('r2Prefix')) || appId;
    const config = await this.loadConfig(r2Prefix);
    if (!config?.jobs?.length) return;

    const enabledJobs = config.jobs.filter(j => j.enabled !== false && !j.disabled);
    if (!enabledJobs.length) return;

    // Daily execution cap check
    const today = new Date().toISOString().slice(0, 10);
    const countKey = `exec_count_${today}`;
    const count = (await this.state.storage.get<number>(countKey)) || 0;
    if (count >= 200) {
      console.log(`app_runtime_daily_limit appId=${appId} count=${count}`);
      await this.scheduleNextAlarm(enabledJobs);
      return;
    }

    for (const job of enabledJobs) {
      const lastRun = await this.state.storage.get<string>(`last_run_${job.id}`);
      if (isCronDue(job.schedule, lastRun)) {
        await this.executeJob(job, appId);
        await this.state.storage.put(`last_run_${job.id}`, new Date().toISOString());
        await this.state.storage.put(countKey, count + 1);
        break; // one job per alarm tick to avoid rate limits
      }
    }

    await this.scheduleNextAlarm(enabledJobs);
  }

  // ---- private helpers ----

  private async resolveAppId(): Promise<string | null> {
    if (this.appId) return this.appId;
    const stored = await this.state.storage.get<string>('appId');
    if (stored) {
      this.appId = stored;
      return stored;
    }
    return null;
  }

  private async loadConfig(r2Prefix: string): Promise<RuntimeConfig | null> {
    try {
      const obj = await this.env.BUCKET.get(`${r2Prefix}/_runtime.json`);
      if (!obj) return null;
      return await obj.json<RuntimeConfig>();
    } catch {
      return null;
    }
  }

  private async scheduleNextAlarm(jobs: AgentJob[]): Promise<void> {
    if (!jobs.length) return;
    const msValues = jobs.map(j => nextRunMs(j.schedule));
    const nextMs = Math.max(60_000, Math.min(...msValues));
    await this.state.storage.setAlarm(Date.now() + nextMs);
  }

  private async ensureRunsTable(appId: string): Promise<void> {
    try {
      await this.env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS "${appId}_job_runs" (
          id TEXT PRIMARY KEY,
          job_id TEXT NOT NULL,
          started_at TEXT NOT NULL,
          finished_at TEXT,
          status TEXT NOT NULL,
          output_json TEXT,
          error TEXT
        )`
      ).run();
    } catch {
      // table may already exist — non-critical
    }
  }

  private async executeJob(job: AgentJob, appId: string): Promise<Record<string, unknown>> {
    const runId = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    const context: Record<string, unknown> = {};
    let status = 'success';
    let outputJson = '';
    let errorMsg = '';

    await this.ensureRunsTable(appId);

    // Check daily cap
    try {
      const today = new Date().toISOString().slice(0, 10);
      const capRow = await this.env.DB.prepare(
        `SELECT COUNT(*) as cnt FROM "${appId}_job_runs" WHERE date(started_at) = ?`
      ).bind(today).first<{ cnt: number }>();
      if ((capRow?.cnt || 0) >= 200) {
        return { ok: false, error: 'Daily execution cap reached (200)' };
      }
    } catch {
      // cap check failure is non-critical
    }

    try {
      for (let i = 0; i < job.steps.length; i++) {
        const step = job.steps[i];
        try {
          const result = await this.executeStep(step, context, appId);
          // Store result in context under step.output name or auto-generated key
          const key = step.output || `step_${i}_${step.type}`;
          context[key] = result;
        } catch (stepErr: unknown) {
          context[`step_${i}_error`] = stepErr instanceof Error ? stepErr.message : String(stepErr);
          // Continue to next step — don't abort the whole job
        }
      }
      outputJson = JSON.stringify(context).slice(0, 8000);
    } catch (err: unknown) {
      status = 'error';
      errorMsg = err instanceof Error ? err.message : String(err);
    }

    const finishedAt = new Date().toISOString();

    try {
      await this.env.DB.prepare(
        `INSERT INTO "${appId}_job_runs" (id, job_id, started_at, finished_at, status, output_json, error)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(runId, job.id, startedAt, finishedAt, status, outputJson || null, errorMsg || null).run();
    } catch {
      // logging failure is non-critical
    }

    console.log(`app_runtime_job appId=${appId} jobId=${job.id} status=${status} runId=${runId}`);
    return { ok: status === 'success', runId, status, output: context, error: errorMsg || undefined };
  }

  private async executeStep(
    step: AgentJobStep,
    context: Record<string, unknown>,
    appId: string
  ): Promise<unknown> {
    switch (step.type) {
      case 'db_query': {
        if (!step.table) return null;
        if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(step.table)) throw new Error('Invalid table name');
        const table = `${appId}_${step.table}`;
        const filter = step.filter || '1=1';
        const { results } = await this.env.DB.prepare(
          `SELECT * FROM "${table}" WHERE ${filter} LIMIT 100`
        ).all();
        return results;
      }

      case 'db_insert': {
        if (!step.table || !step.data) return null;
        if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(step.table)) throw new Error('Invalid table name');
        const table = `${appId}_${step.table}`;
        const rows = Array.isArray(step.data) ? step.data : [step.data];
        for (const raw of rows) {
          const row = raw as Record<string, unknown>;
          if (!row.id) row.id = crypto.randomUUID();
          row.created_at = row.created_at || new Date().toISOString();
          const keys = Object.keys(row);
          await this.env.DB.prepare(
            `INSERT OR IGNORE INTO "${table}" (${keys.map(k => `"${k}"`).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`
          ).bind(...keys.map(k => row[k] as string | number | null)).run();
        }
        return { inserted: rows.length };
      }

      case 'db_update': {
        if (!step.table || !step.data || !step.filter) return null;
        if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(step.table)) throw new Error('Invalid table name');
        const table = `${appId}_${step.table}`;
        const row = step.data as Record<string, unknown>;
        const keys = Object.keys(row);
        const setClause = keys.map(k => `"${k}" = ?`).join(', ');
        const result = await this.env.DB.prepare(
          `UPDATE "${table}" SET ${setClause} WHERE ${step.filter}`
        ).bind(...keys.map(k => row[k] as string | number | null)).run();
        return { updated: result.changes };
      }

      case 'llm': {
        if (!this.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY not configured');
        const prompt = step.prompt ? interpolate(step.prompt, context) : JSON.stringify(context).slice(0, 2000);
        const resp = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': this.env.ANTHROPIC_API_KEY,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: step.model || 'claude-opus-4-6',
            max_tokens: 1024,
            messages: [{ role: 'user', content: prompt }],
          }),
        });
        if (!resp.ok) throw new Error(`Anthropic API error: ${resp.status}`);
        const result = await resp.json() as { content?: { text: string }[] };
        return result.content?.[0]?.text || '';
      }

      case 'email': {
        if (!this.env.RESEND_API_KEY) throw new Error('RESEND_API_KEY not configured');
        const to = step.to ? interpolate(step.to, context) : null;
        if (!to) throw new Error('email step missing "to" field');
        const subject = step.subject ? interpolate(step.subject, context) : '(no subject)';
        const html = step.body ? interpolate(step.body, context) : '';
        const resp = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.env.RESEND_API_KEY}`,
          },
          body: JSON.stringify({
            from: step.from || 'noreply@box.spencers.app',
            to,
            subject,
            html,
          }),
        });
        return { sent: resp.ok, status: resp.status };
      }

      case 'slack': {
        if (!step.webhook_url) throw new Error('slack step missing "webhook_url"');
        const text = step.message ? interpolate(step.message, context) : JSON.stringify(context);
        const resp = await fetch(step.webhook_url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });
        return { sent: resp.ok, status: resp.status };
      }

      case 'webhook': {
        if (!step.url) throw new Error('webhook step missing "url"');
        const resp = await fetch(step.url, {
          method: step.method || 'POST',
          headers: { 'Content-Type': 'application/json', ...step.headers },
          body: JSON.stringify(context),
        });
        const text = await resp.text().catch(() => '');
        return { ok: resp.ok, status: resp.status, body: text.slice(0, 1000) };
      }

      case 'external_api': {
        if (!step.url) throw new Error('external_api step missing "url"');
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          ...step.headers,
        };
        if (step.api_key) {
          headers['Authorization'] = `Bearer ${step.api_key}`;
        }
        const resp = await fetch(step.url, {
          method: step.method || 'GET',
          headers,
        });
        try {
          return await resp.json();
        } catch {
          return { ok: resp.ok, status: resp.status };
        }
      }

      case 'image_generate': {
        if (!this.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY not configured for image generation');
        const imagePrompt = step.prompt
          ? interpolate(step.prompt, context)
          : 'Generate a professional image based on the context';

        // Use Claude to generate an image description + SVG, since we can't
        // call a dedicated image API without additional bindings. Claude
        // produces high-quality SVG illustrations that can be embedded directly.
        const systemPrompt = `You are an image generation assistant. The user will describe an image they need.
Generate a complete, self-contained SVG image that matches their description.

Rules:
- Output ONLY the SVG markup, starting with <svg and ending with </svg>
- Use viewBox="0 0 800 600" for landscape, "0 0 600 800" for portrait
- Use professional colors, clean shapes, and modern design
- Include relevant icons, shapes, and text as appropriate
- Make the SVG visually appealing and production-ready`;

        const resp = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': this.env.ANTHROPIC_API_KEY,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: step.model || 'claude-sonnet-4-5-20250514',
            max_tokens: 4096,
            system: systemPrompt,
            messages: [{ role: 'user', content: imagePrompt }],
          }),
        });

        if (!resp.ok) {
          const errorText = await resp.text().catch(() => '');
          throw new Error(`Image generation API error (${resp.status}): ${errorText.slice(0, 200)}`);
        }

        const data = await resp.json() as {
          content: Array<{ type: string; text?: string }>;
        };
        const svgContent = data.content?.find(c => c.type === 'text')?.text ?? '';

        // Store the generated SVG in R2 if we have a bucket reference
        const imageId = `img_${crypto.randomUUID().slice(0, 12)}`;
        const outputKey = step.output || 'generated_image';

        if (svgContent.includes('<svg')) {
          // Extract just the SVG portion
          const svgMatch = svgContent.match(/<svg[\s\S]*<\/svg>/);
          const cleanSvg = svgMatch ? svgMatch[0] : svgContent;

          try {
            const r2Key = `generated/${this.appId}/${imageId}.svg`;
            await this.env.BUCKET.put(r2Key, cleanSvg, {
              httpMetadata: { contentType: 'image/svg+xml' },
            });
            return {
              [outputKey]: cleanSvg,
              imageId,
              r2Key,
              format: 'svg',
              promptUsed: imagePrompt.slice(0, 200),
            };
          } catch {
            // R2 upload failed — still return the SVG inline
            return {
              [outputKey]: cleanSvg,
              imageId,
              format: 'svg',
              promptUsed: imagePrompt.slice(0, 200),
            };
          }
        }

        // Fallback: Claude didn't produce valid SVG
        return {
          [outputKey]: svgContent,
          imageId,
          format: 'text',
          promptUsed: imagePrompt.slice(0, 200),
          warning: 'Response did not contain valid SVG markup',
        };
      }

      default:
        return { skipped: true };
    }
  }

  // ---- Legacy WebSocket real-time (preserved for backward compat) ----

  private handleWebSocket(request: Request): Response {
    const url = new URL(request.url);
    const channelId = url.searchParams.get('channel') || 'default';
    const { 0: client, 1: server } = new WebSocketPair();

    this.state.acceptWebSocket(server, [channelId]);

    const subs = this.subscribers.get(channelId) || new Set();
    subs.add(server);
    this.subscribers.set(channelId, subs);

    server.addEventListener('close', () => {
      const s = this.subscribers.get(channelId);
      s?.delete(server);
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  private broadcastToChannel(channelId: string, message: unknown): void {
    const subs = this.subscribers.get(channelId);
    if (!subs) return;
    const payload = JSON.stringify(message);
    for (const ws of subs) {
      try {
        ws.send(payload);
      } catch {
        subs.delete(ws);
      }
    }
  }
}
