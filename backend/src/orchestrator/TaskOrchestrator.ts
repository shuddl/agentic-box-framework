// backend/src/orchestrator/TaskOrchestrator.ts
import { DurableObject } from 'cloudflare:workers';

interface Env {
  DB: D1Database;
  WORKSPACES: R2Bucket;
  ANTHROPIC_API_KEY: string;
}

interface TaskState {
  taskId: string;
  userId: string;
  instruction: string;
  inputs: Record<string, any>;
  status: 'pending' | 'planning' | 'executing' | 'completed' | 'failed' | 'cancelled';
  plan: { objective: string; approach: string; steps: Step[]; requiredTools: string[] } | null;
  currentStep: number;
  totalSteps: number;
  outputData: Record<string, any>;
  artifacts: Artifact[];
  executionLog: LogEntry[];
  tokensUsed: number;
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
}

interface Step { stepNumber: number; action: string; description: string; dependencies: number[]; estimatedTokens: number; }
interface Artifact { id: string; filename: string; mimeType: string; size: number; r2Key: string; createdAt: string; }
interface LogEntry { timestamp: string; stepNumber: number; action: string; status: string; message: string; tokensUsed?: number; }

export class TaskOrchestrator extends DurableObject {
  private state: TaskState | null = null;
  private aborted = false;
  private connections: Set<ReadableStreamDefaultController> = new Set();
  private env: Env;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === '/start') return this.start(request);
    if (path === '/stream') return this.stream();
    if (path === '/cancel') { this.aborted = true; return new Response('OK'); }
    if (path === '/status') return new Response(JSON.stringify(this.state || {}));
    return new Response('Not found', { status: 404 });
  }

  private async start(request: Request): Promise<Response> {
    const body = await request.json() as { taskId: string; userId: string; instruction: string; inputs: Record<string, any> };
    
    this.state = {
      taskId: body.taskId, userId: body.userId, instruction: body.instruction, inputs: body.inputs,
      status: 'pending', plan: null, currentStep: 0, totalSteps: 0,
      outputData: {}, artifacts: [], executionLog: [], tokensUsed: 0,
      startedAt: null, completedAt: null, errorMessage: null
    };

    this.ctx.waitUntil(this.execute());
    return new Response(JSON.stringify({ taskId: body.taskId, status: 'pending' }));
  }

  private async execute(): Promise<void> {
    if (!this.state) return;
    this.state.startedAt = new Date().toISOString();
    this.state.status = 'planning';
    this.broadcast('status', { status: 'planning', message: 'Analyzing task...' });

    try {
      // PLANNING
      const plan = await this.plan();
      this.state.plan = plan;
      this.state.totalSteps = plan.steps.length;
      this.state.status = 'executing';
      this.broadcast('plan', { plan });
      await this.persist();

      // EXECUTION
      for (const step of plan.steps) {
        if (this.aborted) throw new Error('Task cancelled');
        this.state.currentStep = step.stepNumber;
        this.broadcast('step', { stepNumber: step.stepNumber, action: step.action, status: 'running', description: step.description });

        const result = await this.executeStep(step);
        this.state.executionLog.push({ timestamp: new Date().toISOString(), stepNumber: step.stepNumber, action: step.action, status: result.success ? 'completed' : 'failed', message: result.message, tokensUsed: result.tokensUsed });
        this.state.tokensUsed += result.tokensUsed;
        this.broadcast('step', { stepNumber: step.stepNumber, action: step.action, status: result.success ? 'completed' : 'failed', tokensUsed: result.tokensUsed });

        if (result.artifact) {
          this.state.artifacts.push(result.artifact);
          this.broadcast('artifact', result.artifact);
        }
        if (!result.success) throw new Error(result.error || 'Step failed');
        await this.persist();
      }

      // COMPLETE
      this.state.status = 'completed';
      this.state.completedAt = new Date().toISOString();
      await this.persist();
      this.broadcast('complete', { status: 'completed', artifacts: this.state.artifacts, totalTokens: this.state.tokensUsed, duration: this.duration() });

    } catch (error) {
      this.state.status = 'failed';
      this.state.errorMessage = error instanceof Error ? error.message : 'Unknown error';
      this.state.completedAt = new Date().toISOString();
      await this.persist();
      this.broadcast('error', { status: 'failed', error: this.state.errorMessage });
    }
  }

  private async plan(): Promise<TaskState['plan'] & {}> {
    const prompt = `You are a task planning agent. Create an execution plan for this task.

TASK: ${this.state!.instruction}
INPUTS: ${JSON.stringify(this.state!.inputs)}

Create a plan with 4-8 concrete steps using these actions:
- search: Search web for information
- analyze: Synthesize/analyze gathered data
- generate: Generate text content
- write_file: Create output file (spreadsheet or document)
- build_frontend: Generate a complete frontend application (HTML/CSS/JS) with a live preview

Respond ONLY with JSON:
{"objective":"goal","approach":"strategy","steps":[{"stepNumber":1,"action":"search","description":"what to do","dependencies":[],"estimatedTokens":1500}],"requiredTools":["search","write_file"]}`;

    const response = await this.claude(prompt, 2000);
    let json = response;
    if (response.includes('```')) json = response.split('```')[1].replace('json', '').trim();
    return JSON.parse(json);
  }

  private async executeStep(step: Step): Promise<{ success: boolean; tokensUsed: number; message: string; artifact?: Artifact; error?: string }> {
    try {
      if (step.action === 'search') {
        const r = await this.claudeWithSearch(`Research: ${step.description}\n\nContext:\n${this.context()}\n\nSearch thoroughly and summarize findings.`);
        this.state!.outputData[`step_${step.stepNumber}`] = { action: 'search', results: this.extractText(r) };
        this.broadcast('output', { content: `Searching: ${step.description}\n${this.extractText(r).slice(0, 500)}...\n\n` });
        return { success: true, tokensUsed: r.usage?.total_tokens || 2000, message: 'Search completed' };
      }
      
      if (step.action === 'analyze') {
        const r = await this.claude(`Analyze this data:\n\nOBJECTIVE: ${this.state!.plan?.objective}\nDATA: ${JSON.stringify(this.state!.outputData)}\nTASK: ${step.description}\n\nProvide comprehensive analysis.`, 4000);
        this.state!.outputData[`step_${step.stepNumber}`] = { action: 'analyze', analysis: r };
        this.broadcast('output', { content: `Analysis:\n${r.slice(0, 500)}...\n\n` });
        return { success: true, tokensUsed: 4000, message: 'Analysis completed' };
      }
      
      if (step.action === 'generate') {
        const r = await this.claude(`Generate content:\n\nTASK: ${this.state!.instruction}\nCONTEXT: ${JSON.stringify(this.state!.outputData)}\nREQUIREMENT: ${step.description}\n\nGenerate high-quality content.`, 6000);
        this.state!.outputData[`step_${step.stepNumber}`] = { action: 'generate', content: r };
        return { success: true, tokensUsed: 6000, message: 'Content generated' };
      }
      
      if (step.action === 'build_frontend') {
        const previewId = `prev_${crypto.randomUUID().slice(0, 12)}`;
        const r2Prefix = `previews/${this.state!.userId}/${previewId}`;
        this.broadcast('status', { status: 'building', message: 'Generating frontend application...' });

        const frontendPrompt = `Generate a complete, self-contained frontend application.

TASK: ${this.state!.instruction}
CONTEXT: ${JSON.stringify(this.state!.outputData)}
REQUIREMENT: ${step.description}

Create a polished, responsive web application. Use modern CSS and vanilla JavaScript.
All assets must be inlined or self-contained (no external CDN dependencies).

Respond ONLY with JSON in this exact format:
{"framework":"static","files":[{"path":"index.html","content":"<!DOCTYPE html>..."},{"path":"styles.css","content":"body {...}"},{"path":"script.js","content":"..."}]}`;

        const r = await this.claude(frontendPrompt, 8000);
        let parsed: { framework: string; files: { path: string; content: string }[] };
        let jsonStr = r;
        const codeBlockMatch = r.match(/```(?:json)?\s*\n([\s\S]*?)\n```/);
        if (codeBlockMatch) jsonStr = codeBlockMatch[1].trim();
        parsed = JSON.parse(jsonStr);

        const fileManifest: string[] = [];
        for (const file of parsed.files) {
          const safePath = file.path.split('/').filter(s => s !== '.' && s !== '..' && s !== '').join('/');
          if (!safePath) continue;
          const r2Key = `${r2Prefix}/${safePath}`;
          await this.env.WORKSPACES.put(r2Key, file.content, { httpMetadata: { contentType: this.mimeType(safePath) } });
          fileManifest.push(safePath);
          this.broadcast('output', { content: `Created: ${safePath}\n` });
        }

        const previewUrl = `/preview/${previewId}/`;
        const now = new Date().toISOString();
        await this.env.DB.prepare(
          `INSERT INTO previews (id, task_id, user_id, name, status, framework, entry_file, r2_prefix, preview_url, build_log, file_manifest, created_at, updated_at) VALUES (?, ?, ?, ?, 'live', ?, 'index.html', ?, ?, '[]', ?, ?, ?)`
        ).bind(previewId, this.state!.taskId, this.state!.userId, step.description.slice(0, 100), parsed.framework || 'static', r2Prefix, previewUrl, JSON.stringify(fileManifest), now, now).run();

        this.broadcast('preview', { previewId, previewUrl, status: 'live', files: fileManifest });

        const totalSize = parsed.files.reduce((s, f) => s + new TextEncoder().encode(f.content).length, 0);
        const artifact: Artifact = { id: previewId, filename: 'index.html', mimeType: 'text/html', size: totalSize, r2Key: `${r2Prefix}/index.html`, createdAt: now };
        return { success: true, tokensUsed: 8000, message: `Preview live at ${previewUrl}`, artifact };
      }

      if (step.action === 'write_file') {
        const isSpreadsheet = /spreadsheet|xlsx|csv|table|matrix/i.test(step.description);
        const format = isSpreadsheet ? 'CSV with headers' : 'Markdown';
        const r = await this.claude(`Create a ${format} file:\n\nTASK: ${this.state!.instruction}\nDATA: ${JSON.stringify(this.state!.outputData)}\nREQUIREMENT: ${step.description}\n\nOutput ONLY the file content, ready for use.`, 8000);
        
        const artifactId = `art_${crypto.randomUUID().slice(0, 12)}`;
        const ext = isSpreadsheet ? 'csv' : 'md';
        const mime = isSpreadsheet ? 'text/csv' : 'text/markdown';
        const filename = `output-${Date.now()}.${ext}`;
        const r2Key = `workspaces/${this.state!.userId}/${this.state!.taskId}/${artifactId}/${filename}`;
        
        await this.env.WORKSPACES.put(r2Key, r, { httpMetadata: { contentType: mime } });
        
        const artifact: Artifact = { id: artifactId, filename, mimeType: mime, size: new TextEncoder().encode(r).length, r2Key, createdAt: new Date().toISOString() };
        return { success: true, tokensUsed: 8000, message: `Created ${filename}`, artifact };
      }

      return { success: false, tokensUsed: 0, message: 'Unknown action', error: `Unknown action: ${step.action}` };
    } catch (e) {
      return { success: false, tokensUsed: 0, message: 'Step failed', error: e instanceof Error ? e.message : 'Unknown' };
    }
  }

  private async claude(prompt: string, maxTokens: number): Promise<string> {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': this.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: 'claude-sonnet-4-20250514', max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] })
    });
    if (!r.ok) throw new Error(`Claude API error: ${await r.text()}`);
    const data = await r.json() as any;
    return data.content[0].text;
  }

  private async claudeWithSearch(prompt: string): Promise<any> {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': this.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: 'claude-sonnet-4-20250514', max_tokens: 4096, tools: [{ type: 'web_search_20250305', name: 'web_search' }], messages: [{ role: 'user', content: prompt }] })
    });
    if (!r.ok) throw new Error(`Claude API error: ${await r.text()}`);
    return r.json();
  }

  private extractText(r: any): string {
    if (typeof r === 'string') return r;
    if (r.content) return r.content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n');
    return JSON.stringify(r);
  }

  private context(): string {
    if (!this.state || !Object.keys(this.state.outputData).length) return 'No previous context.';
    return Object.entries(this.state.outputData).map(([k, v]: [string, any]) => `${k}: ${JSON.stringify(v).slice(0, 500)}`).join('\n\n');
  }

  private stream(): Response {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start: (controller) => {
        this.connections.add(controller);
        if (this.state) controller.enqueue(encoder.encode(`event: status\ndata: ${JSON.stringify({ status: this.state.status, currentStep: this.state.currentStep, totalSteps: this.state.totalSteps })}\n\n`));
      },
      cancel: () => {}
    });
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive', 'Access-Control-Allow-Origin': '*' } });
  }

  private broadcast(event: string, data: any): void {
    const msg = new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    for (const c of this.connections) { try { c.enqueue(msg); } catch { this.connections.delete(c); } }
  }

  private async persist(): Promise<void> {
    if (!this.state) return;
    await this.env.DB.prepare(`UPDATE tasks SET status=?, plan=?, current_step=?, total_steps=?, output_data=?, artifacts=?, execution_log=?, llm_tokens_used=?, started_at=?, completed_at=?, error_message=? WHERE id=?`)
      .bind(this.state.status, JSON.stringify(this.state.plan), this.state.currentStep, this.state.totalSteps, JSON.stringify(this.state.outputData), JSON.stringify(this.state.artifacts), JSON.stringify(this.state.executionLog), this.state.tokensUsed, this.state.startedAt, this.state.completedAt, this.state.errorMessage, this.state.taskId).run();
  }

  private duration(): number {
    if (!this.state?.startedAt || !this.state?.completedAt) return 0;
    return Math.round((new Date(this.state.completedAt).getTime() - new Date(this.state.startedAt).getTime()) / 1000);
  }

  private mimeType(path: string): string {
    const ext = path.split('.').pop()?.toLowerCase() || '';
    const types: Record<string, string> = {
      html: 'text/html', css: 'text/css', js: 'application/javascript', json: 'application/json',
      svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', ico: 'image/x-icon',
      woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf',
    };
    return types[ext] || 'application/octet-stream';
  }
}
