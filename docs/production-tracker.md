# Production Tracker

Status legend:
- `done`
- `in_progress`
- `blocked`
- `not_started`

## Product Readiness Matrix

| Area | Status | Current State | Gap to Close | Owner |
|------|--------|---------------|--------------|-------|
| Founder loop UX (Define/Execute/Decide/Deliver) | in_progress | Visual command center implemented | Add visual regression checks and richer empty/error narratives | Product/FE |
| Goal orchestration engine | done | Durable execution + SSE streaming | Add long-running workload soak validation | BE |
| Interactive build loop (comments + checkpoint replan) | in_progress | Comment queue + checkpoint events + replan endpoint implemented | Add multi-path E2E coverage and checkpoint conflict handling tests | BE/FE/QA |
| Human approval loop | done | Emit + complete human tasks | Add richer task metadata and SLA timing | Product/BE |
| Preview/artifact delivery | done | Embedded live preview pane + preview/artifact history panel + task deliverables API | Add pagination/load-more UX polish | FE |
| Secrets intake and runtime injection | in_progress | Account-level encrypted secret profile APIs + build-start missing-secret gate | Add rotation UX, validation messaging, and secret audit analytics | BE/FE/Sec |
| Cloudflare managed sandbox flow | in_progress | User sandbox status/reconcile/teardown APIs + lifecycle event logging | Complete platform-level automated teardown/retry reconciliation in ops workflow | BE/Ops |
| Access security gate | done | Access JWT assertion verification enabled | Add production key-rotation monitor and alerting | BE/Sec |
| CORS hardening | done | Explicit origin allowlist | Add environment validation guardrails in CI | BE |
| API reliability | in_progress | Retry logic exists for transient errors + telemetry table added | Add circuit-breaker behavior + dashboard wiring | BE |
| Reliability telemetry | in_progress | operational_metrics + sandbox/alert audit tables added | Wire dashboards and alert thresholds from stored metrics | BE/Ops |
| Observability | in_progress | Structured logs + synthetic failure endpoint + alert audit events | Capture staging/prod alert evidence and triage timings | BE/Ops |
| Milestone observability | in_progress | Milestone events in UI + metric schema baseline | Add dashboard thresholds and incident runbooks per milestone stage | BE/Ops |
| QA automation | in_progress | Lint/build/typecheck in CI plus founder-loop Playwright E2E in CI is green | Expand to integration + multi-path E2E suite | QA/FE/BE |
| QA expansion | in_progress | Founder-loop plus interactive-loop E2E specs are present | Add backend API integration suite in CI (deliverables/sandbox/replan contracts) | QA/FE/BE |
| Deliverables browser surface | done | Dedicated artifact/preview history panel and API implemented | Add pagination UX + keyboard accessibility pass | FE |
| Checkpoint + secrets QA expansion | in_progress | E2E scenarios added for runtime comment queue, replan apply, and missing-secret signal | Validate against non-mocked backend in staging | QA/FE/BE |
| Staging smoke run | blocked | Staging evidence file created; wrangler reports no `[env.staging]` configuration | Provision staging env/resources and execute full remote smoke with evidence | Release/Ops |
| Production smoke run | blocked | Production migrations + health check completed; authenticated flow blocked by Access/JWT setup | Run full authenticated smoke (goal/SSE/comment/replan/secrets/human-task) with Access JWT and capture evidence | Release/Ops |
| Alert path validation | blocked | Synthetic endpoint implemented; live alert evidence not captured yet | Trigger synthetic incident with valid Access + ops token and capture Cloudflare+Slack proof | Ops |
| Release governance | in_progress | Release notes template committed; owner vars added in env config (`owner@example.com` placeholders) | Replace placeholders with actual owners and attach signed release notes artifact | Product/Ops |
| Product analytics | in_progress | Analytics event ingestion endpoint + frontend event publishing baseline added | Build funnel dashboards and retention/error cohorts from captured events | Product |
| Multi-user collaboration model | in_progress | Task collaborator schema + collaborator APIs + role-aware read access baseline added | Expand role enforcement across all write paths and UI collaboration controls | Product/BE |

## Minimum Go/No-Go for Pilot Production

- [x] Access JWT verification implemented
- [x] One green E2E founder-loop test in CI
- [x] Interactive checkpoint/comment/replan + encrypted secret APIs implemented
- [ ] Smoke-test runbook executed in staging and production (evidence linked)
- [ ] Error-alert path validated (synthetic failure, Cloudflare + Slack evidence linked)
- [ ] Release notes and rollback owner assigned in release evidence folder

## Suggested Next Sprint (Highest ROI)

1. Execute and document staging + production smoke runs.
2. Run synthetic failure validation in staging + production and attach Cloudflare/Slack evidence.
3. Add backend API integration suite to CI for deliverables/sandbox/replan contracts.
4. Provision `env.staging` Cloudflare resources and Access configuration, then rerun full staging smoke.
