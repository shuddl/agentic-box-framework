---
name: deploy-agentbox
description: Deploy AgentBox frontend and backend to Cloudflare. Frontend to Pages, backend to Workers, preview worker separately. Handles environment variables, secrets, D1 migrations, and domain setup. Auto-activates for "deploy", "ship", "launch", "push to production".
---

# Deploy AgentBox

## Prerequisites

- Cloudflare account authenticated via `wrangler login`
- Environment secrets set (ANTHROPIC_API_KEY, SECRETS_ENCRYPTION_KEY)
- D1 database created and migrations run

## Deployment Order

1. **Backend Worker** (agentbox-engine)
2. **Preview Worker** (agentbox-preview) — if it exists
3. **Frontend** (Cloudflare Pages via next-on-pages)

## Backend Deployment

```bash
cd backend
npx wrangler deploy --env production
```

Verify: `curl https://api.box.j--a.net/api/health` returns 200

## Preview Worker Deployment

```bash
cd preview-worker
npx wrangler deploy --env production
```

Verify: Test a known preview URL loads

## Frontend Deployment

```bash
cd frontend
npm run build
npx wrangler pages deploy .vercel/output/static --project-name agentbox-app
```

Verify: Visit https://box.j--a.net

## D1 Migrations

If new migrations exist:

```bash
cd backend
npx wrangler d1 execute agentbox-core --env production --file migrations/0XX-new-migration.sql
```

## Secrets

```bash
cd backend
echo "value" | npx wrangler secret put SECRET_NAME --env production
```

## Post-Deploy Verification

1. Frontend loads at custom domain
2. Sign in with Clerk works
3. Create a new "Build" goal → see streaming progress
4. Preview URL loads generated app
5. SSE connection stable (no disconnects in 60s)

## Rollback

```bash
# Frontend: Cloudflare Pages dashboard → Deployments → Rollback
# Backend: wrangler rollback --env production
```
