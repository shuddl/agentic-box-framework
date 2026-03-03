# Clerk + CORS + Authenticated Task List Fix (Production)

## Summary
- Date: `2026-02-20`
- Surface: `https://agentbox-app.pages.dev`
- Worker: `https://agentbox-engine.spencer-1d4.workers.dev`
- Pages deploy: `https://98f5e8f4.agentbox-app.pages.dev`

Resolved the launch-blocking chain:
1. Browser CORS failures from direct worker calls
2. Proxy path intercepted/unstable with Clerk middleware
3. Authenticated `/api/tasks` path crashing due production D1 schema drift

## Evidence

### 1) Proxy path healthy
```bash
curl -i 'https://agentbox-app.pages.dev/api/proxy/api/tasks?limit=1'
```
Result: `401` JSON (`Missing Authorization bearer token`) with `x-agentbox-proxy: nextjs`.

### 2) Authenticated task list healthy
Playwright in-browser request capture after fix:
- `GET https://agentbox-app.pages.dev/api/proxy/api/tasks?limit=100` -> `200`

### 3) Root cause captured from worker logs
Wrangler tail captured runtime exception prior to DB patch:
- `D1_ERROR: no such column: goal_type at offset 20: SQLITE_ERROR`

### 4) Production D1 patch applied
Executed on remote `DB`:
```sql
ALTER TABLE tasks ADD COLUMN goal_type TEXT DEFAULT 'custom';
ALTER TABLE tasks ADD COLUMN plan TEXT;
ALTER TABLE tasks ADD COLUMN current_step INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN total_steps INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN execution_log TEXT DEFAULT '[]';
ALTER TABLE tasks ADD COLUMN artifacts TEXT DEFAULT '[]';
ALTER TABLE tasks ADD COLUMN cost_cents INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP;
```

## Notes
- Clerk warning about development keys still appears until live Clerk publishable/secret keys are configured.
- Frontend now routes API traffic through same-origin `/api/proxy` by default unless direct mode is explicitly allowed.
