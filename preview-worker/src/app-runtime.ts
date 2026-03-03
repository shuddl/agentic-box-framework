// preview-worker/src/app-runtime.ts
//
// AppRuntime Durable Object — one instance per deployed app.
// Handles background job scheduling via DO alarms, WebSocket real-time channels.

interface Env {
  BUCKET: R2Bucket;
  DB: D1Database;
  APP_RUNTIME: DurableObjectNamespace;
  RESEND_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
}

interface JobStep {
  type: 'db_query' | 'db_insert' | 'external_api' | 'llm' | 'email' | 'transform';
  table?: string;
  data?: unknown;
  input?: string; // reference to previous step result
  apiId?: string;
  endpointId?: string;
  promptId?: string;
  templateId?: string;
  to?: string;
  mapping?: Record<string, string>;
}

interface JobConfig {
  id: string;
  name: string;
  schedule: string; // cron expression or ISO interval like 'PT6H'
  steps: JobStep[];
}

interface LlmPrompt {
  id: string;
  systemPrompt: string;
  inputMapping: Record<string, string>;
  outputMapping?: Record<string, string>;
  model?: string;
}

interface EmailTemplate {
  id: string;
  subject: string;
  body: string; // supports {{field}} interpolation
  trigger?: {
    table: string;
    operation: 'create' | 'update' | 'delete';
  };
}

interface ExternalApiEndpoint {
  id: string;
  method: string;
  url: string;
  headers?: Record<string, string>;
  cacheTtlSeconds?: number;
}

interface ExternalApi {
  id: string;
  baseUrl: string;
  authType: 'api_key' | 'bearer' | 'basic' | 'none';
  authHeader?: string;
  secretRef?: string; // user_secrets table key
  endpoints: ExternalApiEndpoint[];
}

interface RealtimeChannel {
  id: string;
  table: string;
  events: ('create' | 'update' | 'delete')[];
}

interface RuntimeConfig {
  version: 1;
  appId: string;
  jobs?: JobConfig[];
  llm?: { prompts: LlmPrompt[] };
  email?: { templates: EmailTemplate[]; fromAddress?: string };
  externalApis?: ExternalApi[];
  realtime?: { channels: RealtimeChannel[] };
}

export class AppRuntime {
  state: DurableObjectState;
  env: Env;
  config: RuntimeConfig | null = null;
  appId = '';
  // WebSocket subscribers keyed by channel id
  subscribers: Map<string, Set<WebSocket>> = new Map();

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/init') {
      const { appId, r2Prefix } = await request.json() as { appId: string; r2Prefix: string };
      this.appId = appId;
      await this.state.storage.put('appId', appId);
      await this.state.storage.put('r2Prefix', r2Prefix);
      await this.loadConfig(r2Prefix);
      if (this.config?.jobs?.length) {
        await this.scheduleNextAlarm();
      }
      console.log(`app_runtime_init appId=${appId}`);
      return new Response('OK');
    }

    // WebSocket upgrade for real-time channels
    if (url.pathname === '/ws' && request.headers.get('Upgrade') === 'websocket') {
      return this.handleWebSocket(request);
    }

    // Notify DO of a CRUD event so it can broadcast to subscribers
    if (url.pathname === '/notify' && request.method === 'POST') {
      const { channel, event, data } = await request.json() as {
        channel: string;
        event: string;
        data: unknown;
      };
      this.broadcastToChannel(channel, { event, data });
      return new Response('OK');
    }

    return new Response('Not found', { status: 404 });
  }

  async alarm(): Promise<void> {
    const appId = await this.state.storage.get<string>('appId');
    const r2Prefix = await this.state.storage.get<string>('r2Prefix');
    if (!appId || !r2Prefix) return;

    this.appId = appId;
    await this.loadConfig(r2Prefix);
    if (!this.config?.jobs?.length) return;

    // Daily execution cap
    const today = new Date().toISOString().slice(0, 10);
    const countKey = `exec_count_${today}`;
    const count = (await this.state.storage.get<number>(countKey)) || 0;
    if (count >= 100) {
      console.log(`app_runtime_daily_limit appId=${appId} count=${count}`);
      await this.scheduleNextAlarm();
      return;
    }

    for (const job of this.config.jobs) {
      const lastRun = await this.state.storage.get<string>(`last_run_${job.id}`);
      if (this.isDue(job.schedule, lastRun)) {
        await this.executeJob(job, appId);
        await this.state.storage.put(`last_run_${job.id}`, new Date().toISOString());
        await this.state.storage.put(countKey, count + 1);
        break; // one job per alarm tick
      }
    }

    await this.scheduleNextAlarm();
  }

  private async loadConfig(r2Prefix: string): Promise<void> {
    const obj = await this.env.BUCKET.get(`${r2Prefix}/_runtime.json`);
    if (obj) this.config = await obj.json<RuntimeConfig>();
  }

  private async scheduleNextAlarm(): Promise<void> {
    await this.state.storage.setAlarm(Date.now() + 60_000); // check every minute
  }

  private isDue(schedule: string, lastRun: string | undefined): boolean {
    if (!lastRun) return true;
    const elapsed = Date.now() - new Date(lastRun).getTime();
    // Parse ISO duration (e.g. PT1H, PT6H, P1D) or fall back to 6-hour default
    const match = schedule.match(/^PT?(\d+)([MHDW])$/i);
    if (match) {
      const n = parseInt(match[1], 10);
      const unit = match[2].toUpperCase();
      const ms = unit === 'M' ? n * 60_000
        : unit === 'H' ? n * 3600_000
        : unit === 'D' ? n * 86400_000
        : n * 7 * 86400_000;
      return elapsed >= ms;
    }
    return elapsed >= 6 * 3600_000;
  }

  private async executeJob(job: JobConfig, appId: string): Promise<void> {
    const runId = crypto.randomUUID();
    const startTime = new Date().toISOString();
    let status = 'success';
    let output = '';
    const stepResults: Record<string, unknown> = {};

    try {
      for (const step of job.steps) {
        const result = await this.executeStep(step, appId, stepResults);
        stepResults[step.type] = result;
      }
      output = JSON.stringify(stepResults).slice(0, 4000);
    } catch (err: unknown) {
      status = 'error';
      output = err instanceof Error ? err.message : String(err);
    }

    try {
      await this.env.DB.prepare(
        `INSERT INTO "${appId}_job_runs" (id, job_id, status, output, started_at, completed_at) VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(runId, job.id, status, output, startTime, new Date().toISOString()).run();
    } catch {
      // job_runs table may not exist — non-critical
    }
    console.log(`app_runtime_job appId=${appId} job=${job.id} status=${status}`);
  }

  private async executeStep(
    step: JobStep,
    appId: string,
    context: Record<string, unknown>
  ): Promise<unknown> {
    switch (step.type) {
      case 'db_query': {
        if (!step.table) return null;
        if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(step.table)) throw new Error('Invalid table');
        const table = `${appId}_${step.table}`;
        const { results } = await this.env.DB.prepare(`SELECT * FROM "${table}" LIMIT 100`).all();
        return results;
      }

      case 'db_insert': {
        if (!step.table) return null;
        if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(step.table)) throw new Error('Invalid table');
        const table = `${appId}_${step.table}`;
        const data = step.data || (step.input ? context[step.input] : null);
        const rows = Array.isArray(data) ? data : (data ? [data] : []);
        for (const row of rows as Record<string, unknown>[]) {
          if (!row.id) row.id = crypto.randomUUID();
          row.created_at = row.created_at || new Date().toISOString();
          const keys = Object.keys(row);
          const sql = `INSERT OR IGNORE INTO "${table}" (${keys.map(k => `"${k}"`).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`;
          await this.env.DB.prepare(sql).bind(...keys.map(k => row[k] as string | number | null)).run();
        }
        return { inserted: rows.length };
      }

      case 'llm': {
        if (!step.promptId || !this.config?.llm) return null;
        const prompt = this.config.llm.prompts.find(p => p.id === step.promptId);
        if (!prompt || !this.env.ANTHROPIC_API_KEY) return null;

        const inputData = step.input ? context[step.input] : {};
        const userMsg = JSON.stringify(inputData).slice(0, 2000);

        const resp = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': this.env.ANTHROPIC_API_KEY,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: prompt.model || 'claude-haiku-4-5-20251001',
            max_tokens: 1024,
            system: prompt.systemPrompt,
            messages: [{ role: 'user', content: userMsg }],
          }),
        });
        const result = await resp.json() as { content?: { text: string }[] };
        return result.content?.[0]?.text || '';
      }

      case 'email': {
        if (!step.templateId || !this.config?.email || !this.env.RESEND_API_KEY) return null;
        const template = this.config.email.templates.find(t => t.id === step.templateId);
        if (!template) return null;

        const inputData = (step.input ? context[step.input] : {}) as Record<string, string>;
        const subject = interpolate(template.subject, inputData);
        const body = interpolate(template.body, inputData);
        const to = step.to || inputData.email;
        if (!to) return null;

        const resp = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.env.RESEND_API_KEY}`,
          },
          body: JSON.stringify({
            from: this.config.email.fromAddress || 'noreply@agentbox.app',
            to,
            subject,
            html: body,
          }),
        });
        return { sent: resp.ok, status: resp.status };
      }

      case 'external_api': {
        if (!step.apiId || !step.endpointId || !this.config?.externalApis) return null;
        const api = this.config.externalApis.find(a => a.id === step.apiId);
        const ep = api?.endpoints.find(e => e.id === step.endpointId);
        if (!api || !ep) return null;

        let apiKey = '';
        if (api.secretRef) {
          const secret = await this.env.DB.prepare(
            `SELECT value FROM "${appId}_user_secrets" WHERE key = ?`
          ).bind(api.secretRef).first<{ value: string }>();
          apiKey = secret?.value || '';
        }

        const headers: Record<string, string> = { ...ep.headers };
        if (apiKey) {
          if (api.authType === 'api_key' && api.authHeader) {
            headers[api.authHeader] = apiKey;
          } else if (api.authType === 'bearer') {
            headers['Authorization'] = `Bearer ${apiKey}`;
          }
        }

        const resp = await fetch(`${api.baseUrl}${ep.url}`, {
          method: ep.method || 'GET',
          headers,
        });
        return await resp.json();
      }

      case 'transform': {
        if (!step.mapping || !step.input) return null;
        const source = context[step.input] as Record<string, unknown>;
        const result: Record<string, unknown> = {};
        for (const [outKey, inKey] of Object.entries(step.mapping)) {
          result[outKey] = source?.[inKey];
        }
        return result;
      }

      default:
        return { skipped: true };
    }
  }

  // --- WebSocket real-time ---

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

function interpolate(template: string, data: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => data[key] ?? '');
}
