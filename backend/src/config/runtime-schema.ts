// backend/src/config/runtime-schema.ts

export interface AuthConfig {
  enabled: boolean;
  type: 'email_password';
  roles: string[];           // e.g., ['owner', 'member']
  protectedRoutes: string[]; // e.g., ['/api/*']
  publicRoutes: string[];    // e.g., ['/api/_auth/*']
}

export interface FileStorageConfig {
  enabled: boolean;
  maxFileSizeMB: number;
  maxTotalMB: number;
  allowedTypes: string[]; // e.g., ['image/*', 'application/pdf']
}

export interface RuntimeConfig {
  version: 1;
  appId: string;
  tables: TableDef[];
  endpoints: EndpointDef[];
  seed?: SeedData[];
  auth?: AuthConfig;
  fileStorage?: FileStorageConfig;
  jobs?: JobConfig[];
  llm?: { prompts: LlmPrompt[] };
  email?: { templates: EmailTemplate[]; fromAddress?: string };
  externalApis?: ExternalApi[];
  realtime?: { channels: RealtimeChannel[] };
  payments?: PaymentsConfig;
}

export interface TableDef {
  name: string;
  columns: ColumnDef[];
}

export interface ColumnDef {
  name: string;
  type: 'text' | 'integer' | 'real' | 'blob';
  primaryKey?: boolean;
  notNull?: boolean;
  defaultValue?: string | number | null;
}

export interface EndpointDef {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;  // e.g., "/api/clients" or "/api/clients/:id"
  operation: 'list' | 'get' | 'create' | 'update' | 'delete' | 'query';
  table: string;
  // For 'query' operation — custom WHERE clause
  filter?: string;
  // For 'list' — ORDER BY
  orderBy?: string;
  // For 'list' — search columns
  searchColumns?: string[];
}

export interface SeedData {
  table: string;
  rows: Record<string, unknown>[];
}

// M4 primitive configs

export interface JobStep {
  type: 'db_query' | 'db_insert' | 'external_api' | 'llm' | 'email' | 'transform';
  table?: string;
  data?: unknown;
  input?: string;
  apiId?: string;
  endpointId?: string;
  promptId?: string;
  templateId?: string;
  to?: string;
  mapping?: Record<string, string>;
}

export interface JobConfig {
  id: string;
  name: string;
  schedule: string; // ISO duration e.g. 'PT1H', 'P1D'
  steps: JobStep[];
}

export interface LlmPrompt {
  id: string;
  systemPrompt: string;
  inputMapping: Record<string, string>;
  outputMapping?: Record<string, string>;
  model?: string;
}

export interface EmailTemplate {
  id: string;
  subject: string;
  body: string;
  trigger?: { table: string; operation: 'create' | 'update' | 'delete' };
}

export interface ExternalApiEndpoint {
  id: string;
  method: string;
  url: string;
  headers?: Record<string, string>;
  cacheTtlSeconds?: number;
}

export interface ExternalApi {
  id: string;
  baseUrl: string;
  authType: 'api_key' | 'bearer' | 'basic' | 'none';
  authHeader?: string;
  secretRef?: string;
  endpoints: ExternalApiEndpoint[];
}

export interface RealtimeChannel {
  id: string;
  table: string;
  events: ('create' | 'update' | 'delete')[];
}

// M5 payment config
export interface PaymentProduct {
  id: string;
  name: string;
  priceCents: number;
  mode: 'payment' | 'subscription';
}

export interface PaymentsConfig {
  enabled: boolean;
  secretRef: string; // key in user_secrets for Stripe secret key
  webhookSecret?: string;
  products: PaymentProduct[];
}

/**
 * Generate SQL CREATE TABLE statements from a RuntimeConfig.
 * Table names are prefixed with appId for isolation.
 * Auth and file tables are auto-created when their configs are enabled.
 */
export function generateCreateStatements(config: RuntimeConfig): string[] {
  const stmts = config.tables.map(table => {
    const cols = table.columns.map(col => {
      let def = `${col.name} ${col.type.toUpperCase()}`;
      if (col.primaryKey) def += ' PRIMARY KEY';
      if (col.notNull) def += ' NOT NULL';
      if (col.defaultValue !== undefined) def += ` DEFAULT ${JSON.stringify(col.defaultValue)}`;
      return def;
    });
    return `CREATE TABLE IF NOT EXISTS "${config.appId}_${table.name}" (${cols.join(', ')})`;
  });

  // Auto-create auth tables when auth is enabled
  if (config.auth?.enabled) {
    stmts.push(`CREATE TABLE IF NOT EXISTS "${config.appId}_users" (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      display_name TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`);
    stmts.push(`CREATE TABLE IF NOT EXISTS "${config.appId}_sessions" (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES "${config.appId}_users"(id)
    )`);
    stmts.push(`CREATE TABLE IF NOT EXISTS "${config.appId}_invites" (
      id TEXT PRIMARY KEY,
      email TEXT,
      token TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'member',
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL
    )`);
  }

  // Auto-create files table when file storage is enabled
  if (config.fileStorage?.enabled) {
    stmts.push(`CREATE TABLE IF NOT EXISTS "${config.appId}_files" (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      mime_type TEXT NOT NULL,
      r2_key TEXT NOT NULL,
      record_type TEXT,
      record_id TEXT,
      uploaded_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`);
  }

  // Auto-create job_runs table when background jobs are configured
  if (config.jobs?.length) {
    stmts.push(`CREATE TABLE IF NOT EXISTS "${config.appId}_job_runs" (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      status TEXT NOT NULL,
      output TEXT,
      started_at TEXT NOT NULL,
      completed_at TEXT
    )`);
  }

  // Auto-create llm_usage table when LLM prompts are configured
  if (config.llm?.prompts?.length) {
    stmts.push(`CREATE TABLE IF NOT EXISTS "${config.appId}_llm_usage" (
      id TEXT PRIMARY KEY,
      prompt_id TEXT NOT NULL,
      input_tokens INTEGER,
      output_tokens INTEGER,
      model TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`);
  }

  // Auto-create payments table when Stripe payments are enabled
  if (config.payments?.enabled) {
    stmts.push(`CREATE TABLE IF NOT EXISTS "${config.appId}_payments" (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      amount INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'usd',
      status TEXT NOT NULL,
      stripe_id TEXT,
      customer_email TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`);
  }

  // Always create analytics table for page view logging (Growth workspace)
  stmts.push(`CREATE TABLE IF NOT EXISTS "${config.appId}_analytics" (
    id TEXT PRIMARY KEY,
    path TEXT NOT NULL,
    referrer TEXT DEFAULT '',
    ip_hash TEXT DEFAULT '',
    user_agent TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  // Always create errors table for API error logging (Operate workspace)
  stmts.push(`CREATE TABLE IF NOT EXISTS "${config.appId}_errors" (
    id TEXT PRIMARY KEY,
    path TEXT NOT NULL,
    method TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  return stmts;
}

/**
 * Prefix a table name with the app ID for D1 isolation.
 */
export function prefixTable(appId: string, table: string): string {
  return `${appId}_${table}`;
}
