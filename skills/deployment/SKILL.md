---
name: deployment
description: Orchestrate multi-service releases with additive migrations, dependency-aware deployment order, authenticated smoke checks, and rollback anchors.
---

# SKILL: Deployment

## Purpose
Deliver predictable releases across backend, frontend, and infrastructure with proof-based verification and fast rollback.

## When to Load
Use for staging/production deploys, migration rollouts, release hardening, rollback drills, and post-deploy evidence capture.

## Prerequisites
- Release owner and rollback owner assigned.
- Environment secrets and Access configuration validated.
- Additive migration files reviewed.
- Smoke scripts available (`scripts/smoke-prod-authenticated.sh`).

## Architecture Pattern
Deploy in dependency-safe order: schema -> backend runtime -> frontend -> authenticated smoke -> alert path validation -> evidence archive.

```bash
# 1) Migration
wrangler d1 execute agentbox-core --file=./backend/migrations/008_agent_os_runtime.sql --remote

# 2) Backend/Worker deploy
npm --prefix backend run deploy

# 3) Frontend deploy
npm --prefix frontend run deploy

# 4) Authenticated smoke
CF_ACCESS_JWT=<jwt> OPS_TRIGGER_TOKEN=<token> API_BASE=<url> ./scripts/smoke-prod-authenticated.sh
```

```bash
# Rollback anchor capture
git rev-parse HEAD > docs/release-evidence/$(date +%F)/rollback.sha
wrangler versions list > docs/release-evidence/$(date +%F)/worker-versions.txt
```

## Anti-Patterns
- Deploying runtime before required schema changes.
- Running unauthenticated smoke in Access-gated production.
- Treating rollout as complete without release evidence artifacts.
- Shipping with placeholder Access runtime values.
- No rollback anchor or verification checklist.

## Quality Gate
- [ ] Migrations run successfully and outputs are archived.
- [ ] Backend/frontend deploy order follows dependency constraints.
- [ ] Authenticated production smoke passes core founder-loop path.
- [ ] Synthetic alert path is validated with delivery proof.
- [ ] Release notes and production tracker are updated with concrete status.
- [ ] Rollback procedure is documented and executable.

## Reference Examples
- Google SRE release engineering playbooks.
- Cloudflare Workers production rollout practices.
- GitHub deployment evidence and incident rollback standards.

## Iteration Protocol
1. If smoke fails, halt rollout and classify failure as config, data, or code.
2. If alert validation fails, inspect provider/webhook/secret configuration before redeploying.
3. If migration issues appear, restore from backup and replay validated migration set.
4. If only frontend fails, roll back frontend independently while keeping backend stable.
5. Escalate when rollback cannot restore baseline service health within SLA.
