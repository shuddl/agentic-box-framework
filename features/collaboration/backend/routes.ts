/**
 * Collaboration REST API route handlers.
 *
 * These functions are pure data handlers that receive a D1Database instance and
 * typed parameters. They are NOT registered as HTTP routes here; registration
 * happens in backend/src/index.ts (separate wiring task).
 *
 * Assumptions:
 *   - The `collab_sessions` table exists in D1 with columns:
 *       id TEXT PRIMARY KEY,
 *       task_id TEXT NOT NULL,
 *       user_id TEXT NOT NULL,
 *       status TEXT NOT NULL DEFAULT 'active',
 *       section TEXT,
 *       joined_at TEXT NOT NULL,
 *       last_seen_at TEXT NOT NULL,
 *       UNIQUE(task_id, user_id)
 *     If the table does not yet exist, a migration should be created separately.
 *   - Auth is enforced before calling these handlers. The `userId` parameter is
 *     the authenticated user extracted from requestContext.
 *   - Task access checks (owner/editor/viewer) are performed by the caller
 *     before invoking these handlers, consistent with the existing collaborator
 *     routes in index.ts.
 *   - Session "active" means the user has explicitly joined. The session is
 *     marked "disconnected" on leave. Stale sessions (no heartbeat for > 5 min)
 *     can be cleaned up by a future scheduled job.
 *   - D1 is typed as `any` to avoid workers-types dependency in this feature
 *     module. The actual D1Database type is provided at wiring time.
 *
 * API paths (for route registration in index.ts):
 *   GET  /api/collab/:taskId/collaborators   — list active collaborators
 *   POST /api/collab/:taskId/join            — join a collaboration session
 *   POST /api/collab/:taskId/leave           — leave a collaboration session
 */

import type {
  CollaborationSession,
  ListSessionsResult,
  JoinSessionResult,
  LeaveSessionResult,
} from '../shared/types';

// ---------------------------------------------------------------------------
// D1 row shape (snake_case from SQLite)
// ---------------------------------------------------------------------------

interface RawSessionRow {
  id: string;
  task_id: string;
  user_id: string;
  status: 'active' | 'disconnected';
  section: string | null;
  joined_at: string;
  last_seen_at: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function mapSessionRow(row: RawSessionRow): CollaborationSession {
  return {
    id: row.id,
    taskId: row.task_id,
    userId: row.user_id,
    status: row.status,
    section: row.section,
    joinedAt: row.joined_at,
    lastSeenAt: row.last_seen_at,
  };
}

/** Generate a prefixed random ID. */
function sessionId(): string {
  // crypto.randomUUID is available in Cloudflare Workers runtime
  return `csess_${crypto.randomUUID().slice(0, 12)}`;
}

// ---------------------------------------------------------------------------
// Ensure collab_sessions table exists (idempotent)
// ---------------------------------------------------------------------------

/**
 * Creates the collab_sessions table if it does not exist. Called lazily on
 * first route hit so no separate migration is required during development.
 * In production, a proper numbered migration should be used instead.
 */
async function ensureSessionsTable(db: any): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS collab_sessions (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        section TEXT,
        joined_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        UNIQUE(task_id, user_id)
      )`
    )
    .run();
}

// ---------------------------------------------------------------------------
// listCollaboratorSessions — GET /api/collab/:taskId/collaborators
// ---------------------------------------------------------------------------

/**
 * Returns all active collaboration sessions for a task. This is the REST
 * equivalent of the CollaborationDO's /users WebSocket endpoint, but backed
 * by D1 for persistence across reconnects.
 */
export async function listCollaboratorSessions(
  db: any,
  taskId: string,
  userId: string
): Promise<ListSessionsResult> {
  await ensureSessionsTable(db);

  const rows = await db
    .prepare(
      `SELECT id, task_id, user_id, status, section, joined_at, last_seen_at
       FROM collab_sessions
       WHERE task_id = ? AND status = 'active'
       ORDER BY joined_at ASC`
    )
    .bind(taskId)
    .all();

  const sessions = ((rows as any).results ?? []).map(
    (row: RawSessionRow) => mapSessionRow(row)
  );

  console.log(
    `[collaboration] listCollaboratorSessions taskId=${taskId} requestedBy=${userId} -> ${sessions.length} active sessions`
  );

  return { sessions };
}

// ---------------------------------------------------------------------------
// joinSession — POST /api/collab/:taskId/join
// ---------------------------------------------------------------------------

/**
 * Joins (or re-joins) a collaboration session for the authenticated user.
 * Uses INSERT ... ON CONFLICT to handle re-joins idempotently: if the user
 * already has a session row it is updated to 'active' with a fresh timestamp.
 */
export async function joinSession(
  db: any,
  taskId: string,
  userId: string,
  section?: string | null
): Promise<JoinSessionResult> {
  await ensureSessionsTable(db);

  const id = sessionId();
  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO collab_sessions (id, task_id, user_id, status, section, joined_at, last_seen_at)
       VALUES (?, ?, ?, 'active', ?, ?, ?)
       ON CONFLICT(task_id, user_id) DO UPDATE SET
         status = 'active',
         section = excluded.section,
         last_seen_at = excluded.last_seen_at`
    )
    .bind(id, taskId, userId, section ?? null, now, now)
    .run();

  // Read back the actual row (may have pre-existing id if upserted)
  const row = await db
    .prepare(
      `SELECT id, task_id, user_id, status, section, joined_at, last_seen_at
       FROM collab_sessions
       WHERE task_id = ? AND user_id = ?
       LIMIT 1`
    )
    .bind(taskId, userId)
    .first();

  const session = mapSessionRow(row as RawSessionRow);

  console.log(
    `[collaboration] joinSession taskId=${taskId} userId=${userId} sessionId=${session.id} -> joined`
  );

  return { session, joined: true };
}

// ---------------------------------------------------------------------------
// leaveSession — POST /api/collab/:taskId/leave
// ---------------------------------------------------------------------------

/**
 * Marks the user's session as 'disconnected'. The row is kept for audit
 * purposes and to allow quick re-join detection.
 */
export async function leaveSession(
  db: any,
  taskId: string,
  userId: string
): Promise<LeaveSessionResult> {
  await ensureSessionsTable(db);

  const now = new Date().toISOString();

  await db
    .prepare(
      `UPDATE collab_sessions
       SET status = 'disconnected', last_seen_at = ?
       WHERE task_id = ? AND user_id = ?`
    )
    .bind(now, taskId, userId)
    .run();

  console.log(
    `[collaboration] leaveSession taskId=${taskId} userId=${userId} -> left`
  );

  return { taskId, userId, left: true };
}

// ---------------------------------------------------------------------------
// handleCollabRoute — unified route dispatcher
// ---------------------------------------------------------------------------

/**
 * Entry point called from index.ts. Matches sub-paths under
 * `/api/collab/:taskId/...` and dispatches to the correct handler.
 *
 * @param request  - incoming HTTP request
 * @param taskId   - extracted from URL path
 * @param db       - D1 database binding (typed as `any`)
 * @param userId   - authenticated user ID from requestContext
 * @returns Response or null if the sub-path is not handled here
 *
 * Assumptions:
 *   - Task access has already been verified by the caller.
 *   - CORS headers are applied by the caller's response wrapper.
 */
export async function handleCollabRoute(
  request: Request,
  taskId: string,
  db: any,
  userId: string
): Promise<Response | null> {
  const url = new URL(request.url);
  const subPath = url.pathname.replace(`/api/collab/${taskId}`, '');

  // GET /api/collab/:taskId/collaborators
  if (subPath === '/collaborators' && request.method === 'GET') {
    const result = await listCollaboratorSessions(db, taskId, userId);
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // POST /api/collab/:taskId/join
  if (subPath === '/join' && request.method === 'POST') {
    let section: string | null = null;
    try {
      const body = await request.json() as { section?: string };
      section = body.section ?? null;
    } catch {
      // No body or invalid JSON — section defaults to null
    }

    const result = await joinSession(db, taskId, userId, section);
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // POST /api/collab/:taskId/leave
  if (subPath === '/leave' && request.method === 'POST') {
    const result = await leaveSession(db, taskId, userId);
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Sub-path not handled by this module
  return null;
}
