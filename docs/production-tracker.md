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
| Staging smoke run | done | Staging env/resources provisioned, remote migrations + smoke evidence captured in release evidence docs | Add Access-enabled staging pass if moving staging auth to strict mode | Release/Ops |
| Production smoke run | in_progress | Runtime v2 production deployment complete; authenticated smoke script supports run IDs + manifest output | Capture fresh production run evidence using `scripts/smoke-prod-auth.sh` and link manifest in release notes | Release/Ops |
| Alert path validation | in_progress | Synthetic alert endpoint is wired and evidence capture flow is standardized | Capture production synthetic alert proof with `OPS_TRIGGER_TOKEN` and attach Slack evidence URL | Ops |
| Runtime v2 dual-write foundation | in_progress | Runtime v2 migration (`009`) deployed in staging + production, read mode remains `shadow`, parity mismatch baseline is zero | Progress read path from shadow -> canary -> full after authenticated pilot run evidence stays clean | BE/Ops |
| Release governance | done | Release/rollback owners assigned (`spencer@prettygood.work`) and release notes artifact added | Keep release notes updated per deployment | Product/Ops |
| Product analytics | in_progress | Analytics event ingestion endpoint + frontend event publishing baseline added | Build funnel dashboards and retention/error cohorts from captured events | Product |
| Multi-user collaboration model | in_progress | Task collaborator schema + collaborator APIs + role-aware write access extended to command center plus preview mutation controls | Add invite/accept lifecycle and role-audit test matrix for remaining workspace file mutation paths | Product/BE/FE |
| Task graph decomposition + DAG scheduling | in_progress | Goal decomposition API + graph persistence + dependency-aware execution waves in orchestrator baseline shipped | Validate DAG behavior against non-mocked staging workloads and harden deadlock recovery policy | BE/QA |
| Agent memory + message bus | in_progress | Agent memory/message tables + APIs + orchestrator bootstrap/progress writes shipped | Add retention/replay controls and delivery acknowledgement policies | BE/Ops |
| Coordinator escalation loop | in_progress | Coordinator status + escalation events persisted and streamed via SSE | Tune escalation policy and wire intervention queue SLA handling | BE/Product |
| Cost center telemetry | in_progress | Per-step cost event capture + summary API + command center cost panel shipped | Calibrate estimated token-cost model against provider billing exports | BE/Product |
| Secret audit trail | in_progress | Secret upsert/delete audit events + API + command center audit panel shipped | Add compliance export and retention controls | Sec/BE/FE |

## Minimum Go/No-Go for Pilot Production

- [x] One authenticated API mode configured for pilot runbook execution
- [x] One green E2E founder-loop test in CI
- [x] Interactive checkpoint/comment/replan + encrypted secret APIs implemented
- [ ] Smoke-test runbook executed in staging and production with manifest + run ID
- [ ] Error-alert path validated (synthetic failure + Slack evidence linked)
- [ ] Runtime v2 parity mismatch metric remains zero during shadow reads for pilot smoke runs
- [x] Release notes and rollback owner assigned in release evidence folder

## Paid Pilot Release Gates (Evidence IDs Required)

1. `GATE-SMOKE-PROD`: Production authenticated smoke run manifest ID (`manifest.json`) captured.
2. `GATE-ALERT-PROD`: Synthetic alert run proof captured (`synthetic-failure.json` + Slack reference URL).
3. `GATE-RUNTIME-PARITY`: `runtime_parity_mismatch_count=0` for pilot validation runs.
4. `GATE-WORKFLOW-PASSES`: Ten successful pilot workflows logged with run IDs and no Sev-1.
5. `GATE-CUSTOMER-COUNT`: Five paying pilot customers onboarded with at least one successful run each.

## Suggested Next Sprint (Highest ROI)

1. Execute `scripts/smoke-prod-auth.sh` and capture a fresh production evidence manifest.
2. Capture synthetic alert evidence with `OPS_TRIGGER_TOKEN` and attach Slack proof link.
3. Run authenticated smoke with run IDs, then verify runtime v2 parity remains clean in the smoke window.
4. Add backend integration coverage for non-mocked runtime paths.
5. Add pilot run ledger entries (run ID, customer, outcome, incident severity) for V1 exit tracking.
