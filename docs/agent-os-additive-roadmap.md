# AgentBox Additive Roadmap Status (2026-02-17)

This document tracks implementation status for the six-phase additive path.
No destructive re-approach is permitted; all changes are backward-compatible extensions.

## Phase Status

| Phase | Status | Shipped in this repo | Remaining to close |
|---|---|---|---|
| 1. Production hardening closure | in_progress | Authenticated smoke script (`scripts/smoke-prod-authenticated.sh`), release evidence scaffold (`docs/release-evidence/2026-02-17/production/migrations-and-smoke.md`), runbook updates (`docs/launch-runbook.md`) | Run production smoke with valid Access JWT and capture Slack alert proof artifacts |
| 2. QA + reliability depth | in_progress | Integration/E2E coverage expanded for new APIs and command center surfaces; CI commands documented in `skills/testing-automation/SKILL.md` | Add behavior-level API permission matrix tests and long-run soak/recovery automation |
| 3. Collaboration + governance completion | in_progress | Role hierarchy helpers + collaborator CRUD + governance UI controls in command center; secret audit API and panel | Extend role enforcement to remaining preview/file mutation flows and add invite lifecycle |
| 4. Agent OS runtime uplift | in_progress | Goal graph APIs, decomposition persistence, dependency-aware scheduler waves, per-agent memory store, message bus, coordinator status/escalation loop, task cost telemetry | Validate complex multi-agent DAG behavior under staging non-mocked workloads and tune deadlock/escalation policy |
| 5. Specialized agent capability completion | in_progress | Agent role mapping in orchestrator, task-agent tracking, and seven missing skill scaffolds under `skills/` | Wire concrete toolchains and production validation scenarios per role |
| 6. Human command center + marketplace outcomes | in_progress | Command center now exposes collaboration controls, DAG/coordinator view, memory bus, cost center, and secret audit stream | Add full DAG visualization, intervention queue SLA handling, and outcome-billing/rating primitives |

## Public Interface Additions (Backward-Compatible)

Implemented API additions:
- `GET /api/tasks/:id/graph`
- `POST /api/tasks/:id/graph/decompose`
- `GET /api/tasks/:id/memory`
- `POST /api/tasks/:id/memory`
- `GET /api/tasks/:id/messages`
- `POST /api/tasks/:id/messages`
- `GET /api/tasks/:id/coordinator`
- `GET /api/tasks/:id/costs`
- `DELETE /api/tasks/:id/collaborators/:userId`
- `GET /api/secrets/audit`

No existing task endpoint was removed or broken.

## Skill Stack Implemented In-Repo

Added missing skills as first-class local protocols:
- `skills/email-automation/SKILL.md`
- `skills/seo-optimization/SKILL.md`
- `skills/social-media/SKILL.md`
- `skills/payment-processing/SKILL.md`
- `skills/testing-automation/SKILL.md`
- `skills/deployment/SKILL.md`
- `skills/data-pipeline/SKILL.md`

Each includes: purpose, trigger rules, prerequisites, canonical architecture pattern with code, anti-patterns, quality gate, references, and iteration protocol.

## Blocking External Inputs

1. Valid production Cloudflare Access JWT for authenticated smoke.
2. Production `OPS_TRIGGER_TOKEN` and `SLACK_ALERT_WEBHOOK` for alert-path proof.
3. Final production Access runtime values (`ACCESS_TEAM_DOMAIN`, `ACCESS_AUDIENCE`) for closeout evidence.
