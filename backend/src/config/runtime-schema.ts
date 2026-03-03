// backend/src/config/runtime-schema.ts

export interface RuntimeConfig {
  version: 1;
  appId: string;
  tables: TableDef[];
  endpoints: EndpointDef[];
  seed?: SeedData[];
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

/**
 * Generate SQL CREATE TABLE statements from a RuntimeConfig.
 * Table names are prefixed with appId for isolation.
 */
export function generateCreateStatements(config: RuntimeConfig): string[] {
  return config.tables.map(table => {
    const cols = table.columns.map(col => {
      let def = `${col.name} ${col.type.toUpperCase()}`;
      if (col.primaryKey) def += ' PRIMARY KEY';
      if (col.notNull) def += ' NOT NULL';
      if (col.defaultValue !== undefined) def += ` DEFAULT ${JSON.stringify(col.defaultValue)}`;
      return def;
    });
    return `CREATE TABLE IF NOT EXISTS "${config.appId}_${table.name}" (${cols.join(', ')})`;
  });
}

/**
 * Prefix a table name with the app ID for D1 isolation.
 */
export function prefixTable(appId: string, table: string): string {
  return `${appId}_${table}`;
}
