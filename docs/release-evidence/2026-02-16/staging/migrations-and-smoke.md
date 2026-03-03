# Staging Migration + Smoke Evidence (2026-02-16)

## Environment Provisioning

- Added `[env.staging]` config in `backend/wrangler.toml`
- Created staging D1:
  - name: `agentbox-core-staging`
  - id: `ce87ae6d-5801-47d6-abe8-31ccca377a65`
- Created staging R2 bucket:
  - name: `agentbox-workspaces-staging`
- Deployed staging worker:
  - URL: `https://agentbox-engine-staging.spencer-1d4.workers.dev`
  - Version: `f6a7d968-0abf-41c2-b96c-2497f357c49b`

## Secrets Applied (staging)

- `OPS_TRIGGER_TOKEN` uploaded for `agentbox-engine-staging`
- `SECRETS_ENCRYPTION_KEY` uploaded for `agentbox-engine-staging`

## Migration Execution (Remote Staging)

Executed in order with `--env staging --remote`:

1. `001_tasks.sql`
2. `002_templates.sql`
3. `003_previews.sql`
4. `004_goals_and_human_tasks.sql`
5. `005_interactive_loop.sql`
6. `006_launch_hardening.sql`

Result: success for all files.
Final bookmark: `00000000-00000028-00005014-631afd8e79941acb6b2e8ed5c13b5665`.

## Smoke Results (Staging)

1. `GET /api/health`
- Result: `200 OK`

2. `POST /api/tasks` with `x-user-id: owner`
- Result: `201 Created`
- Task ID: `task_2795f985-f65`

3. `GET /api/tasks/:id/stream`
- Result: stream opened and emitted `status` event (`failed` state observed due model/runtime config in staging)

4. `POST /api/ops/synthetic-failure` with `x-ops-token`
- Result: `200 OK`
- Event ID: `alert_94da2c1a-c79`

## Remaining Staging Gaps

- End-to-end authenticated Access path validation is not covered in staging because staging is configured with `DEV_BYPASS_AUTH=true` for smoke convenience.
- Slack delivery proof for synthetic alert still requires setting `SLACK_ALERT_WEBHOOK` in staging.
