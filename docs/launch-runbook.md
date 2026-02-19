# Launch Runbook

## Pre-Launch

1. Verify Cloudflare auth: `npx wrangler whoami`
2. Validate production config guardrails:
   - `./scripts/validate-prod-config.sh`
3. Backup D1:
   - `npx wrangler d1 export agentbox-core --output=backup-$(date +%F).sql`
4. Deploy migrations in staging, then production: `npm run db:migrate` from `backend/`
   - staging requires `[env.staging]` bindings and `--env staging --remote`
5. Deploy backend and frontend
6. Capture evidence under:
   - `docs/release-evidence/<date>/staging`
   - `docs/release-evidence/<date>/production`
7. Run authenticated production smoke script:
   - `ACCESS_CLIENT_ID=<id> ACCESS_CLIENT_SECRET=<secret> OPS_TRIGGER_TOKEN=<token> ./scripts/smoke-prod-auth.sh`
   - or JWT path: `CF_ACCESS_JWT=<jwt> OPS_TRIGGER_TOKEN=<token> API_BASE=<worker-url> ./scripts/smoke-prod-authenticated.sh`
8. Run synthetic alert validation:
   - `POST /api/ops/synthetic-failure` with `x-ops-token` header
   - validate Cloudflare-side failure signal
   - validate Slack notification receipt
9. Validate analytics and collaboration launch surfaces:
   - `GET /api/analytics/funnel`
   - `GET /api/analytics/retention?windowDays=7`
   - `GET /api/analytics/errors`
   - collaborator invite lifecycle endpoints under `/api/tasks/:id/collaborators/invites`
10. Validate capability graph and runtime-policy surfaces:
   - `POST /api/tasks/:id/capability-graph/compile`
   - `GET /api/tasks/:id/capability-graph`
   - `POST /api/tasks/:id/capability-graph/:nodeId/retry`
   - `GET /api/tasks/:id/agents/:agentId/runtime`
   - `POST /api/tasks/:id/agents/:agentId/runtime/policy`
   - `GET /api/tasks/:id/artifacts/:artifactId/evaluations`

## Rollback

1. Rollback worker to last known good deploy:
   - `npx wrangler deployments list`
   - `npx wrangler rollback <deployment-id>`
2. If data migration issue occurs:
   - restore D1 from latest backup in a maintenance window
3. Re-run smoke tests after rollback

## Go/No-Go

- Go only if:
  - goal creation succeeds
  - SSE updates stream
  - checkpoint comment/replan flow works
  - missing-secret block + resume works
  - human task lifecycle works
  - synthetic alert validation evidence exists
  - analytics read APIs return bounded-window data
  - collaboration invite lifecycle validated (create/list/accept/revoke)
  - capability graph compile + retry validated for authenticated task
  - runtime policy upsert + audit trail validated
  - artifact evaluation records visible with quality-gate status
  - release notes populated (`docs/release-notes-template.md`)
  - Cloudflare Access blocks unauthenticated API calls
  - `task graph / memory / message bus / coordinator / cost` API checks succeed for authenticated task
