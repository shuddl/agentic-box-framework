# AgentBox Deployment Guide

## Infrastructure

| Resource | Status | Name |
|----------|--------|------|
| D1 Database | Required | `agentbox-core` |
| R2 Bucket | Required | `agentbox-workspaces` |
| Worker + Durable Object | Required | `agentbox-engine` |

## Pre-Deploy Checklist

- `npx wrangler whoami` returns the target account
- `backend/.env.example` values reflected in `backend/wrangler.toml`
- `npx wrangler secret put ANTHROPIC_API_KEY` set for the environment
- `npx wrangler secret put SECRETS_ENCRYPTION_KEY` set for the environment
- `npx wrangler secret put OPS_TRIGGER_TOKEN` set for synthetic alert validation
- `npx wrangler secret put SLACK_ALERT_WEBHOOK` set for Slack validation path
- Cloudflare Access policy is configured for the frontend and worker
- `ALLOWED_ORIGINS` matches deployed frontend origin

## Deployment Steps

### 1. Install dependencies

```bash
cd backend
npm install
cd ../frontend
npm install
```

### 2. Run DB migrations

```bash
cd backend
npm run db:migrate
```

### 3. Deploy worker

```bash
cd backend
npm run deploy
```

### 4. Deploy frontend

```bash
cd frontend
npm run build
# Deploy output using your frontend platform
```

### 5. Smoke test

```bash
# Health
curl https://agentbox-engine.<subdomain>.workers.dev/api/health

# Create goal (dev only; production should pass Cloudflare Access headers)
curl -X POST https://agentbox-engine.<subdomain>.workers.dev/api/tasks \
  -H "Content-Type: application/json" \
  -H "x-user-id: owner" \
  -d '{"instruction":"Generate a deployment checklist","goalType":"operate"}'

# Synthetic alert validation (internal only)
curl -X POST https://agentbox-engine.<subdomain>.workers.dev/api/ops/synthetic-failure \
  -H "Content-Type: application/json" \
  -H "x-ops-token: <OPS_TRIGGER_TOKEN>" \
  -d '{"mode":"log_only","detail":"staging validation"}'
```

## Quick Commands

```bash
# Tail worker logs
cd backend
npm run tail

# List R2 objects
npx wrangler r2 object list agentbox-workspaces

# Check recent tasks
npx wrangler d1 execute agentbox-core --command "SELECT id,status,created_at FROM tasks ORDER BY created_at DESC LIMIT 20"
```

## Security Notes

- Keep `REQUIRE_CLOUDFLARE_ACCESS=true` in production.
- Keep `DEV_BYPASS_AUTH=false` in production.
- Never use wildcard CORS origins in production.
