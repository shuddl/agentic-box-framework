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
  - release notes populated (`docs/release-notes-template.md`)
  - Cloudflare Access blocks unauthenticated API calls
  - `task graph / memory / message bus / coordinator / cost` API checks succeed for authenticated task
