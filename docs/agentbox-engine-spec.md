# AgentBox Task Execution Engine
## Technical Specification v1.0

---

## 1. System Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              AGENTBOX ENGINE                                 │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌─────────────┐     ┌─────────────┐     ┌─────────────┐     ┌──────────┐  │
│  │   Frontend  │────▶│  API Layer  │────▶│  Orchestrator│────▶│ Delivery │  │
│  │   (Next.js) │◀────│  (Workers)  │◀────│ (Durable Obj)│◀────│  Engine  │  │
│  └─────────────┘     └─────────────┘     └─────────────┘     └──────────┘  │
│         │                   │                   │                   │       │
│         │                   ▼                   ▼                   │       │
│         │            ┌─────────────┐     ┌─────────────┐           │       │
│         │            │     D1      │     │   Claude    │           │       │
│         │            │  (Metadata) │     │    API      │           │       │
│         │            └─────────────┘     └─────────────┘           │       │
│         │                                       │                   │       │
│         │                   ┌───────────────────┘                   │       │
│         │                   ▼                                       │       │
│         │            ┌─────────────┐     ┌─────────────┐           │       │
│         └───────────▶│     R2      │◀────│    Tools    │◀──────────┘       │
│                      │ (Workspaces)│     │  Framework  │                   │
│                      └─────────────┘     └─────────────┘                   │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Data Models

### 2.1 Extended D1 Schema

```sql
-- Users (extends existing)
ALTER TABLE users ADD COLUMN api_key TEXT UNIQUE;
ALTER TABLE users ADD COLUMN api_key_created_at DATETIME;
ALTER TABLE users ADD COLUMN settings TEXT; -- JSON blob for preferences

-- Tasks (extends existing)
ALTER TABLE tasks ADD COLUMN plan TEXT; -- JSON: array of planned steps
ALTER TABLE tasks ADD COLUMN current_step INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN total_steps INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN execution_log TEXT; -- JSON: detailed execution history
ALTER TABLE tasks ADD COLUMN artifacts TEXT; -- JSON: array of output file paths
ALTER TABLE tasks ADD COLUMN cost_cents INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN template_id INTEGER;

-- Task Templates
CREATE TABLE IF NOT EXISTS task_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  prompt_template TEXT NOT NULL,
  input_schema TEXT NOT NULL, -- JSON Schema for required inputs
  output_schema TEXT, -- JSON Schema for expected outputs
  estimated_steps INTEGER DEFAULT 5,
  estimated_seconds INTEGER DEFAULT 60,
  is_public BOOLEAN DEFAULT true,
  created_by INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  usage_count INTEGER DEFAULT 0
);

-- Task Steps (for granular tracking)
CREATE TABLE IF NOT EXISTS task_steps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL,
  step_number INTEGER NOT NULL,
  action TEXT NOT NULL, -- 'search', 'analyze', 'generate', 'write_file', etc.
  description TEXT,
  status TEXT DEFAULT 'pending', -- pending, running, completed, failed
  input_data TEXT, -- JSON
  output_data TEXT, -- JSON
  tokens_used INTEGER DEFAULT 0,
  started_at DATETIME,
  completed_at DATETIME,
  error_message TEXT,
  FOREIGN KEY (task_id) REFERENCES tasks(id)
);

CREATE INDEX idx_task_steps_task ON task_steps(task_id);
CREATE INDEX idx_templates_category ON task_templates(category);
CREATE INDEX idx_templates_slug ON task_templates(slug);

-- Seed initial templates
INSERT INTO task_templates (name, slug, category, description, prompt_template, input_schema, estimated_steps, estimated_seconds) VALUES
('Competitor Research', 'competitor-research', 'research', 'Research competitors and build comparison matrix', 
'Research the following competitors: {{competitors}}. For each, find: {{data_points}}. Output as a structured comparison in {{format}}.', 
'{"type":"object","required":["competitors","data_points","format"],"properties":{"competitors":{"type":"string","description":"Comma-separated list of competitors"},"data_points":{"type":"string","description":"What to research (pricing, features, etc.)"},"format":{"type":"string","enum":["spreadsheet","report","table"]}}}',
8, 120),

('Content Brief', 'content-brief', 'content', 'Research and create content brief for a topic',
'Create a comprehensive content brief for: {{topic}}. Target audience: {{audience}}. Include: outline, key points, sources, SEO keywords. Format: {{format}}.',
'{"type":"object","required":["topic","audience","format"],"properties":{"topic":{"type":"string"},"audience":{"type":"string"},"format":{"type":"string","enum":["doc","markdown"]}}}',
6, 90),

('Data Analysis', 'data-analysis', 'analysis', 'Analyze data and produce insights report',
'Analyze the provided data. Questions to answer: {{questions}}. Output: {{deliverable}}.',
'{"type":"object","required":["questions","deliverable"],"properties":{"questions":{"type":"string"},"deliverable":{"type":"string"}}}',
5, 60),

('Custom Task', 'custom', 'custom', 'Freeform task execution',
'{{instruction}}',
'{"type":"object","required":["instruction"],"properties":{"instruction":{"type":"string","description":"Full task description"}}}',
10, 180);
```

### 2.2 TypeScript Interfaces

```typescript
// types/task.ts

export type TaskStatus = 'pending' | 'planning' | 'executing' | 'completed' | 'failed' | 'cancelled';
export type StepStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
export type StepAction = 'search' | 'fetch' | 'analyze' | 'generate' | 'write_file' | 'code_execute' | 'human_review';

export interface Task {
  id: string;
  userId: string;
  title: string;
  description: string;
  templateId?: string;
  status: TaskStatus;
  priority: number;
  
  // Planning
  plan: TaskPlan | null;
  currentStep: number;
  totalSteps: number;
  
  // Execution
  inputData: Record<string, any>;
  outputData: Record<string, any> | null;
  artifacts: Artifact[];
  executionLog: ExecutionLogEntry[];
  
  // Metrics
  tokensUsed: number;
  costCents: number;
  
  // Timestamps
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  
  // Error handling
  errorMessage: string | null;
  retryCount: number;
}

export interface TaskPlan {
  objective: string;
  approach: string;
  steps: PlannedStep[];
  estimatedDuration: number; // seconds
  requiredTools: string[];
}

export interface PlannedStep {
  stepNumber: number;
  action: StepAction;
  description: string;
  dependencies: number[]; // step numbers this depends on
  estimatedTokens: number;
}

export interface ExecutionLogEntry {
  timestamp: string;
  stepNumber: number;
  action: StepAction;
  status: StepStatus;
  message: string;
  duration?: number;
  tokensUsed?: number;
  details?: Record<string, any>;
}

export interface Artifact {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  r2Key: string;
  downloadUrl?: string;
  createdAt: string;
}

export interface TaskTemplate {
  id: string;
  name: string;
  slug: string;
  category: string;
  description: string;
  promptTemplate: string;
  inputSchema: JSONSchema;
  outputSchema?: JSONSchema;
  estimatedSteps: number;
  estimatedSeconds: number;
  isPublic: boolean;
  usageCount: number;
}

export interface TaskSubmission {
  templateSlug?: string;
  title?: string;
  instruction: string;
  inputs?: Record<string, any>;
  files?: UploadedFile[];
  priority?: number;
}

export interface UploadedFile {
  filename: string;
  mimeType: string;
  size: number;
  r2Key: string;
}
```

---

## 3. API Contracts

### 3.1 REST Endpoints

```yaml
# Task Management
POST   /api/tasks              # Create new task
GET    /api/tasks              # List user's tasks
GET    /api/tasks/:id          # Get task details
DELETE /api/tasks/:id          # Cancel/delete task
POST   /api/tasks/:id/retry    # Retry failed task

# Real-time Updates
GET    /api/tasks/:id/stream   # SSE stream for task progress

# Templates
GET    /api/templates          # List available templates
GET    /api/templates/:slug    # Get template details

# Workspaces
GET    /api/workspaces         # List user workspaces
GET    /api/workspaces/:id/files  # List files in workspace
GET    /api/files/:id          # Get file download URL
DELETE /api/files/:id          # Delete file

# User
GET    /api/user               # Get current user
PATCH  /api/user               # Update user settings
POST   /api/user/api-key       # Generate new API key
```

### 3.2 Request/Response Examples

#### Create Task
```typescript
// POST /api/tasks
// Request
{
  "templateSlug": "competitor-research", // optional
  "title": "Q1 Competitor Pricing Analysis",
  "instruction": "Research pricing for Mixpanel, Amplitude, and Heap. Compare features, pricing tiers, and enterprise options. Output as spreadsheet.",
  "inputs": {
    "competitors": "Mixpanel, Amplitude, Heap",
    "data_points": "pricing tiers, key features, enterprise options, integrations",
    "format": "spreadsheet"
  },
  "priority": 1
}

// Response
{
  "id": "task_abc123",
  "status": "pending",
  "title": "Q1 Competitor Pricing Analysis",
  "estimatedSeconds": 120,
  "queuePosition": 1,
  "createdAt": "2026-01-27T10:00:00Z"
}
```

#### Task Progress Stream (SSE)
```typescript
// GET /api/tasks/:id/stream
// Response: Server-Sent Events

event: status
data: {"status": "planning", "message": "Analyzing task requirements..."}

event: plan
data: {"plan": {"steps": [...], "estimatedDuration": 90}}

event: step
data: {"stepNumber": 1, "action": "search", "status": "running", "description": "Searching Mixpanel pricing..."}

event: step
data: {"stepNumber": 1, "action": "search", "status": "completed", "tokensUsed": 1200}

event: step
data: {"stepNumber": 2, "action": "search", "status": "running", "description": "Searching Amplitude pricing..."}

event: artifact
data: {"id": "art_xyz", "filename": "competitor-analysis.xlsx", "size": 45000}

event: complete
data: {"status": "completed", "artifacts": [...], "totalTokens": 8500, "duration": 87}
```

#### Task Details
```typescript
// GET /api/tasks/:id
{
  "id": "task_abc123",
  "status": "completed",
  "title": "Q1 Competitor Pricing Analysis",
  "description": "Research pricing for Mixpanel, Amplitude, and Heap...",
  "plan": {
    "objective": "Create comprehensive competitor pricing comparison",
    "approach": "Research each competitor individually, then synthesize into comparison matrix",
    "steps": [
      {"stepNumber": 1, "action": "search", "description": "Research Mixpanel pricing"},
      {"stepNumber": 2, "action": "search", "description": "Research Amplitude pricing"},
      {"stepNumber": 3, "action": "search", "description": "Research Heap pricing"},
      {"stepNumber": 4, "action": "analyze", "description": "Compare and synthesize findings"},
      {"stepNumber": 5, "action": "write_file", "description": "Generate spreadsheet"}
    ]
  },
  "currentStep": 5,
  "totalSteps": 5,
  "artifacts": [
    {
      "id": "art_xyz789",
      "filename": "competitor-analysis.xlsx",
      "mimeType": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "size": 45000,
      "downloadUrl": "https://r2.agentbox.ai/workspaces/user_123/art_xyz789/competitor-analysis.xlsx?token=..."
    }
  ],
  "executionLog": [
    {"timestamp": "2026-01-27T10:00:05Z", "stepNumber": 1, "action": "search", "status": "completed", "message": "Found Mixpanel pricing page", "tokensUsed": 1200},
    // ... more entries
  ],
  "tokensUsed": 8500,
  "costCents": 12,
  "createdAt": "2026-01-27T10:00:00Z",
  "startedAt": "2026-01-27T10:00:02Z",
  "completedAt": "2026-01-27T10:01:29Z"
}
```

---

## 4. Execution Engine (Durable Object)

### 4.1 Core Orchestrator

```typescript
// src/orchestrator/TaskOrchestrator.ts

import { DurableObject } from 'cloudflare:workers';

interface Env {
  DB: D1Database;
  WORKSPACES: R2Bucket;
  ANTHROPIC_API_KEY: string;
}

export class TaskOrchestrator extends DurableObject {
  private task: Task | null = null;
  private abortController: AbortController | null = null;
  private sseConnections: Set<ReadableStreamDefaultController> = new Set();

  constructor(state: DurableObjectState, env: Env) {
    super(state, env);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    
    switch (url.pathname) {
      case '/start':
        return this.startTask(request);
      case '/status':
        return this.getStatus();
      case '/stream':
        return this.streamProgress();
      case '/cancel':
        return this.cancelTask();
      default:
        return new Response('Not found', { status: 404 });
    }
  }

  private async startTask(request: Request): Promise<Response> {
    const submission: TaskSubmission = await request.json();
    
    // Initialize task
    this.task = await this.initializeTask(submission);
    this.broadcast({ event: 'status', data: { status: 'planning', message: 'Analyzing task...' } });
    
    // Run execution in background
    this.ctx.waitUntil(this.executeTask());
    
    return Response.json({ id: this.task.id, status: 'planning' });
  }

  private async executeTask(): Promise<void> {
    if (!this.task) return;
    
    this.abortController = new AbortController();
    
    try {
      // Phase 1: Planning
      const plan = await this.planTask();
      this.task.plan = plan;
      this.task.totalSteps = plan.steps.length;
      this.task.status = 'executing';
      this.broadcast({ event: 'plan', data: { plan } });
      
      // Phase 2: Execution
      for (const step of plan.steps) {
        if (this.abortController.signal.aborted) {
          throw new Error('Task cancelled');
        }
        
        this.task.currentStep = step.stepNumber;
        this.broadcast({ 
          event: 'step', 
          data: { 
            stepNumber: step.stepNumber, 
            action: step.action, 
            status: 'running',
            description: step.description 
          }
        });
        
        const result = await this.executeStep(step);
        
        this.broadcast({
          event: 'step',
          data: {
            stepNumber: step.stepNumber,
            action: step.action,
            status: result.success ? 'completed' : 'failed',
            tokensUsed: result.tokensUsed,
            ...(result.artifact && { artifact: result.artifact })
          }
        });
        
        if (!result.success) {
          throw new Error(result.error || 'Step execution failed');
        }
      }
      
      // Phase 3: Finalization
      this.task.status = 'completed';
      this.task.completedAt = new Date().toISOString();
      await this.persistTask();
      
      this.broadcast({
        event: 'complete',
        data: {
          status: 'completed',
          artifacts: this.task.artifacts,
          totalTokens: this.task.tokensUsed,
          duration: this.calculateDuration()
        }
      });
      
    } catch (error) {
      this.task.status = 'failed';
      this.task.errorMessage = error instanceof Error ? error.message : 'Unknown error';
      await this.persistTask();
      
      this.broadcast({
        event: 'error',
        data: { status: 'failed', error: this.task.errorMessage }
      });
    }
  }

  private async planTask(): Promise<TaskPlan> {
    const planningPrompt = `You are a task planning agent. Analyze the following task and create an execution plan.

TASK: ${this.task!.description}

INPUT DATA: ${JSON.stringify(this.task!.inputData)}

Create a plan with concrete steps. Each step should use one of these actions:
- search: Search the web for information
- fetch: Fetch a specific URL
- analyze: Analyze/synthesize gathered information
- generate: Generate text content
- write_file: Create a file (spreadsheet, document, etc.)
- code_execute: Run code for data processing

Respond in JSON format:
{
  "objective": "Clear statement of the goal",
  "approach": "High-level strategy",
  "steps": [
    {
      "stepNumber": 1,
      "action": "search",
      "description": "What this step does",
      "dependencies": [],
      "estimatedTokens": 1000
    }
  ],
  "requiredTools": ["search", "write_file"]
}`;

    const response = await this.callClaude(planningPrompt, { maxTokens: 2000 });
    return JSON.parse(response);
  }

  private async executeStep(step: PlannedStep): Promise<StepResult> {
    const stepStartTime = Date.now();
    
    try {
      let result: any;
      let tokensUsed = 0;
      let artifact: Artifact | undefined;
      
      switch (step.action) {
        case 'search':
          result = await this.executeSearch(step);
          tokensUsed = result.tokensUsed;
          break;
          
        case 'fetch':
          result = await this.executeFetch(step);
          break;
          
        case 'analyze':
          result = await this.executeAnalysis(step);
          tokensUsed = result.tokensUsed;
          break;
          
        case 'generate':
          result = await this.executeGeneration(step);
          tokensUsed = result.tokensUsed;
          break;
          
        case 'write_file':
          result = await this.executeFileWrite(step);
          tokensUsed = result.tokensUsed;
          artifact = result.artifact;
          if (artifact) this.task!.artifacts.push(artifact);
          break;
          
        case 'code_execute':
          result = await this.executeCode(step);
          break;
          
        default:
          throw new Error(`Unknown action: ${step.action}`);
      }
      
      // Log execution
      this.task!.executionLog.push({
        timestamp: new Date().toISOString(),
        stepNumber: step.stepNumber,
        action: step.action,
        status: 'completed',
        message: result.message || 'Step completed',
        duration: Date.now() - stepStartTime,
        tokensUsed
      });
      
      this.task!.tokensUsed += tokensUsed;
      
      return { success: true, tokensUsed, artifact };
      
    } catch (error) {
      this.task!.executionLog.push({
        timestamp: new Date().toISOString(),
        stepNumber: step.stepNumber,
        action: step.action,
        status: 'failed',
        message: error instanceof Error ? error.message : 'Unknown error',
        duration: Date.now() - stepStartTime
      });
      
      return { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error',
        tokensUsed: 0
      };
    }
  }

  private async executeSearch(step: PlannedStep): Promise<{ message: string; tokensUsed: number; data: any }> {
    // Use Claude with web search tool
    const searchPrompt = `Execute this search task: ${step.description}

Context from previous steps:
${this.getContextFromPreviousSteps()}

Search thoroughly and extract relevant information. Return structured data.`;

    const response = await this.callClaudeWithTools(searchPrompt, ['web_search']);
    
    // Store results in task context for subsequent steps
    this.task!.outputData = {
      ...this.task!.outputData,
      [`step_${step.stepNumber}_results`]: response.content
    };
    
    return {
      message: `Search completed: ${step.description}`,
      tokensUsed: response.usage.total_tokens,
      data: response.content
    };
  }

  private async executeFileWrite(step: PlannedStep): Promise<{ message: string; tokensUsed: number; artifact: Artifact }> {
    // Determine file type from step description
    const fileType = this.inferFileType(step.description);
    
    const generatePrompt = `Generate a ${fileType} file based on:

TASK: ${this.task!.description}

COLLECTED DATA:
${JSON.stringify(this.task!.outputData, null, 2)}

STEP INSTRUCTION: ${step.description}

Generate the complete file content. For spreadsheets, output as CSV. For documents, output as Markdown.`;

    const response = await this.callClaude(generatePrompt, { maxTokens: 8000 });
    
    // Convert and upload to R2
    const { buffer, filename, mimeType } = await this.convertToFile(response, fileType);
    const r2Key = `workspaces/${this.task!.userId}/${this.task!.id}/${filename}`;
    
    await this.env.WORKSPACES.put(r2Key, buffer, {
      httpMetadata: { contentType: mimeType }
    });
    
    const artifact: Artifact = {
      id: `art_${crypto.randomUUID().slice(0, 8)}`,
      filename,
      mimeType,
      size: buffer.byteLength,
      r2Key,
      createdAt: new Date().toISOString()
    };
    
    return {
      message: `File created: ${filename}`,
      tokensUsed: response.usage?.total_tokens || 0,
      artifact
    };
  }

  private async callClaude(prompt: string, options: { maxTokens?: number } = {}): Promise<string> {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: options.maxTokens || 4096,
        messages: [{ role: 'user', content: prompt }]
      })
    });
    
    const data = await response.json();
    return data.content[0].text;
  }

  private async callClaudeWithTools(prompt: string, tools: string[]): Promise<any> {
    const toolDefinitions = tools.map(t => this.getToolDefinition(t));
    
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4096,
        tools: toolDefinitions,
        messages: [{ role: 'user', content: prompt }]
      })
    });
    
    return response.json();
  }

  private streamProgress(): Response {
    const encoder = new TextEncoder();
    
    const stream = new ReadableStream({
      start: (controller) => {
        this.sseConnections.add(controller);
        
        // Send current state
        if (this.task) {
          controller.enqueue(encoder.encode(`event: status\ndata: ${JSON.stringify({ status: this.task.status })}\n\n`));
        }
      },
      cancel: (controller) => {
        this.sseConnections.delete(controller);
      }
    });
    
    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive'
      }
    });
  }

  private broadcast(event: { event: string; data: any }): void {
    const encoder = new TextEncoder();
    const message = encoder.encode(`event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`);
    
    for (const controller of this.sseConnections) {
      try {
        controller.enqueue(message);
      } catch {
        this.sseConnections.delete(controller);
      }
    }
  }

  // ... additional helper methods
}

interface StepResult {
  success: boolean;
  tokensUsed: number;
  artifact?: Artifact;
  error?: string;
}
```

---

## 5. Tool Framework

### 5.1 Available Tools

| Tool | Description | Implementation |
|------|-------------|----------------|
| `web_search` | Search the web | Claude built-in |
| `web_fetch` | Fetch URL content | Claude built-in |
| `file_read` | Read uploaded files | R2 + parsing |
| `file_write` | Write output files | R2 + conversion |
| `spreadsheet_create` | Create XLSX files | ExcelJS library |
| `document_create` | Create DOCX files | docx library |
| `pdf_create` | Create PDF files | pdf-lib |
| `code_execute` | Run JS/Python code | Workers + sandbox |
| `image_generate` | Generate images | Workers AI |

### 5.2 File Conversion Pipeline

```typescript
// src/tools/FileConverter.ts

import ExcelJS from 'exceljs';
import { Document, Packer, Paragraph } from 'docx';

export class FileConverter {
  
  async convertToFile(content: string, fileType: string): Promise<{ buffer: ArrayBuffer; filename: string; mimeType: string }> {
    switch (fileType) {
      case 'spreadsheet':
        return this.createSpreadsheet(content);
      case 'document':
        return this.createDocument(content);
      case 'pdf':
        return this.createPDF(content);
      case 'markdown':
        return this.createMarkdown(content);
      default:
        return this.createTextFile(content);
    }
  }

  private async createSpreadsheet(csvContent: string): Promise<{ buffer: ArrayBuffer; filename: string; mimeType: string }> {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Data');
    
    // Parse CSV and populate worksheet
    const rows = csvContent.split('\n').map(row => row.split(','));
    rows.forEach((row, index) => {
      worksheet.addRow(row);
      if (index === 0) {
        worksheet.getRow(1).font = { bold: true };
      }
    });
    
    // Auto-fit columns
    worksheet.columns.forEach(column => {
      column.width = 15;
    });
    
    const buffer = await workbook.xlsx.writeBuffer();
    
    return {
      buffer: buffer as ArrayBuffer,
      filename: `output-${Date.now()}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    };
  }

  private async createDocument(markdownContent: string): Promise<{ buffer: ArrayBuffer; filename: string; mimeType: string }> {
    // Convert markdown to docx structure
    const doc = new Document({
      sections: [{
        properties: {},
        children: this.markdownToDocxParagraphs(markdownContent)
      }]
    });
    
    const buffer = await Packer.toBuffer(doc);
    
    return {
      buffer,
      filename: `output-${Date.now()}.docx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    };
  }

  // ... additional conversion methods
}
```

---

## 6. Cost Tracking

### 6.1 Pricing Model

```typescript
// src/billing/CostCalculator.ts

const PRICING = {
  claude_sonnet_input: 0.003,   // per 1K tokens
  claude_sonnet_output: 0.015,  // per 1K tokens
  web_search: 0.01,             // per search
  file_storage_gb_month: 0.015, // per GB/month
  compute_second: 0.00001       // per second
};

export function calculateTaskCost(task: Task): number {
  let totalCents = 0;
  
  // LLM costs
  const inputTokens = task.executionLog.reduce((sum, log) => sum + (log.inputTokens || 0), 0);
  const outputTokens = task.executionLog.reduce((sum, log) => sum + (log.outputTokens || 0), 0);
  
  totalCents += (inputTokens / 1000) * PRICING.claude_sonnet_input * 100;
  totalCents += (outputTokens / 1000) * PRICING.claude_sonnet_output * 100;
  
  // Search costs
  const searchCount = task.executionLog.filter(log => log.action === 'search').length;
  totalCents += searchCount * PRICING.web_search * 100;
  
  // Round up to nearest cent
  return Math.ceil(totalCents);
}
```

---

## 7. Security Considerations

### 7.1 Isolation
- Each task runs in isolated Durable Object instance
- User workspaces isolated by R2 prefix
- Signed URLs for file downloads (1-hour expiry)

### 7.2 Rate Limits
- 10 concurrent tasks per user
- 100 tasks per day (Starter)
- 500 tasks per day (Pro)

### 7.3 Input Validation
- JSON schema validation for template inputs
- File type/size restrictions (100MB max)
- Prompt injection detection

---

## 8. Deployment Configuration

### 8.1 Wrangler Config

```toml
name = "agentbox-engine"
main = "src/index.ts"
compatibility_date = "2024-01-01"

[[d1_databases]]
binding = "DB"
database_name = "agentbox-core"
database_id = "a6996478-36e2-4863-b3d8-93c1617a87a6"

[[r2_buckets]]
binding = "WORKSPACES"
bucket_name = "agentbox-workspaces"

[[durable_objects.bindings]]
name = "TASK_ORCHESTRATOR"
class_name = "TaskOrchestrator"

[[migrations]]
tag = "v1"
new_classes = ["TaskOrchestrator"]

[vars]
ENVIRONMENT = "production"

# Secrets (add via wrangler secret put)
# ANTHROPIC_API_KEY
```
