# AgentBox

Ship outcomes, not prompts.

AgentBox is an autonomous execution layer for founder-operators: you define a goal, the system plans and executes it, streams progress live, asks for approval only when needed, and returns artifacts and previews.

## Product Positioning

### Primary Persona
- Founder-operator shipping product, growth, and ops outcomes quickly.

### Secondary Persona
- Solo builder teams running lightweight delivery loops.

## User Journey (Founder Product Loop)

1. Define
- Enter a goal (`build`, `grow`, `operate`, `custom`).
- Add outcome context such as deliverable type, deadline, and priority.

2. Execute
- AgentBox creates a step plan and executes it.
- Timeline events stream in real time over SSE.
- Founder can comment while execution is active; comments queue for checkpoint application.

3. Decide
- If the workflow blocks, AgentBox emits a human approval task.
- Founder resolves the task to unblock delivery.

4. Deliver
- AgentBox emits preview/artifact events.
- Founder gets embedded live preview plus final outputs for handoff.

## What It Does (Current)

- Goal orchestration end-to-end (`/api/tasks`, durable orchestrator).
- Live timeline streaming (`/api/tasks/:id/stream`).
- Checkpoint-driven execution control (`phase`/`milestone`) with queued replan support.
- In-progress founder comments + PRD delta endpoints (`/api/tasks/:id/comments`, `/api/tasks/:id/replan`).
- Deliverables history API + panel (`/api/tasks/:id/deliverables`).
- Preview pipeline (`/preview/:id/*`) backed by R2 + D1 metadata.
- Human approval loop (`/api/human-tasks`, complete via PATCH).
- Account-level encrypted provider secret profiles (`/api/secrets/*`) with build-start secret gating.
- Managed Cloudflare sandbox metadata per user/environment with stage-ready events.
- Objective-driven autonomous iteration loops (multi-cycle execution toward measurable targets).
- Agent force orchestration with per-task specialist agents, each assigned a sandbox namespace and role goal.
- Goal decomposition service with dependency-valid task graphs (`/api/tasks/:id/graph`, `/api/tasks/:id/graph/decompose`).
- Agent memory and message bus APIs for per-agent state and coordinator communication.
- Coordinator status/escalation telemetry and per-task cost center APIs.
- Sandbox lifecycle APIs (`/api/sandboxes/:userId/status`, `/api/sandboxes/:userId/reconcile`, `/api/sandboxes/:id/teardown`).
- Synthetic alert validation endpoint (`/api/ops/synthetic-failure`, internal token-protected).
- Access-gated internal deployment model (Cloudflare Access JWT verification path).
- Optional Clerk bearer-token auth path for app endpoints (hybrid with Access perimeter).
- Retry logic for transient API failures in frontend GET requests and Anthropic calls.

## What It Does Not (Yet)

- Enterprise-grade multi-tenant RBAC and permission model.
- End-to-end regression suite (E2E/integration tests).
- Deep product analytics, usage intelligence, and SLA/error-budget dashboards.
- Full client portal / white-label collaborative delivery surface.
- Hard Cloudflare resource provisioning lifecycle automation (current release tracks managed sandbox metadata and stage readiness in-app).

## Ideal Use Case

- A founder needs to ship a concrete deliverable quickly (prototype, report, content pack, operational output), wants continuous visibility while it runs, and can provide occasional human approvals.

## Not Ideal Use Case

- Large multi-role organizations requiring strict role permissions, complex approval chains, and audited enterprise workflow controls out of the box.

## Key Features

- Cinematic command center UI organized by the founder loop:
  - Define (goal intake)
  - Execute (visual timeline)
  - Decide (approval tasks)
  - Deliver (previews + artifacts)
- Real-time orchestration lifecycle events.
- Durable execution state persisted in D1.
- Artifact and preview storage in R2.

## Architecture

- Compute: Cloudflare Workers + Durable Objects
- Database: Cloudflare D1
- Storage: Cloudflare R2
- AI: Anthropic Claude Sonnet + web search tools
- Frontend: Next.js + Tailwind

## API Surface

### Tasks
- `POST /api/tasks`
- `GET /api/tasks`
- `GET /api/tasks/:id`
- `GET /api/tasks/:id/stream`
- `DELETE /api/tasks/:id`
- `GET /api/tasks/:id/comments`
- `POST /api/tasks/:id/comments`
- `POST /api/tasks/:id/replan`
- `GET /api/tasks/:id/deliverables`
- `GET /api/tasks/:id/collaborators`
- `POST /api/tasks/:id/collaborators`
- `DELETE /api/tasks/:id/collaborators/:userId`
- `GET /api/tasks/:id/graph`
- `POST /api/tasks/:id/graph/decompose`
- `GET /api/tasks/:id/memory`
- `POST /api/tasks/:id/memory`
- `GET /api/tasks/:id/messages`
- `POST /api/tasks/:id/messages`
- `GET /api/tasks/:id/coordinator`
- `GET /api/tasks/:id/costs`

### Human Tasks
- `GET /api/human-tasks`
- `PATCH /api/human-tasks/:id`

### Templates
- `GET /api/templates`
- `GET /api/templates/:slug`

### Previews
- `GET /api/previews`
- `GET /api/previews/:id`
- `PATCH /api/previews/:id`
- `DELETE /api/previews/:id`
- `GET /preview/:id/*`

### Secrets
- `GET /api/secrets/status`
- `GET /api/secrets/audit`
- `POST /api/secrets`
- `DELETE /api/secrets/:provider`

### Sandboxes
- `GET /api/sandboxes/:userId/status`
- `POST /api/sandboxes/:userId/reconcile`
- `POST /api/sandboxes/:id/teardown`

### Ops + Analytics
- `POST /api/ops/synthetic-failure` (internal token-protected)
- `POST /api/analytics/events`

## Quick Start

### Backend

```bash
cd backend
npm install
npx wrangler secret put ANTHROPIC_API_KEY
npm run db:migrate
npm run deploy
```

### Frontend

```bash
cd frontend
npm install
cp .env.example .env.local
npm run build
```

## Environment

### Backend vars (`wrangler.toml`)

- `ALLOWED_ORIGINS`
- `REQUIRE_CLOUDFLARE_ACCESS`
- `ENABLE_CLERK_AUTH`
- `DEV_BYPASS_AUTH`
- `RUNTIME_V2_DUAL_WRITE`
- `RUNTIME_V2_READ_MODE` (`off` | `shadow` | `canary` | `full`)
- `SECRETS_ENCRYPTION_KEY`
- `CLERK_ISSUER`
- `CLERK_AUDIENCE`
- `CLERK_JWKS_URL`

### Frontend vars (`.env.local`)

- `NEXT_PUBLIC_API_URL`
- `NEXT_PUBLIC_DEV_USER_ID`
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`
- `NEXT_PUBLIC_ENABLE_CLERK_AUTH`
- `NEXT_PUBLIC_CLERK_TOKEN_TEMPLATE`
- `NEXT_PUBLIC_CLERK_USE_TOKEN_TEMPLATE` (optional, default `false`)

## Production Gaps (Current)

See the live tracker: [`docs/production-tracker.md`](docs/production-tracker.md)

Top open gaps:
- E2E regression coverage depth (beyond founder-loop smoke + new checkpoint/secrets flows)
- Product analytics instrumentation
- Collaboration and multi-user controls
- Cloudflare sandbox resource provisioning automation beyond metadata/state tracking
- Staging environment provisioning and full authenticated smoke evidence capture

## Development Strength Grade

Overall: **B-**

Rubric:
- Architecture: **B+**
- UX coherence: **B**
- Reliability hardening: **C+**
- Security maturity: **B-**
- QA discipline: **C**

Roadmap to raise grade:
1. Expand Playwright from founder-loop smoke test to multi-path regression suite.
2. Add structured analytics and error-budget metrics.
3. Add role-aware collaboration controls.

## Launch and Ops Docs

- Deployment: [`docs/agentbox-deployment.md`](docs/agentbox-deployment.md)
- Runbook: [`docs/launch-runbook.md`](docs/launch-runbook.md)
- Pilot ops: [`docs/pilot-ops-runbook.md`](docs/pilot-ops-runbook.md)
- Pilot ledger template: [`docs/pilot-workflow-ledger-template.md`](docs/pilot-workflow-ledger-template.md)
- Observability: [`docs/observability.md`](docs/observability.md)
- Production tracker: [`docs/production-tracker.md`](docs/production-tracker.md)

## License

MIT
