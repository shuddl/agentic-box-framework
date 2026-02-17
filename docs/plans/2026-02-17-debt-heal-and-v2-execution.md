# AgentBox Debt-Heal + V2 Execution Plan (AI-Timid ICP)

## Exact End Goal
Ship a stable paid-pilot core for AI-timid 40-65 users where a first-time user can go from chat intake to approved foundation pack, execution, accepted outcome, and credit charge with auditable evidence and no critical regressions.

## Definition of Done
- End-to-end happy path passes in staging-like conditions:
  - `chat -> foundation approve -> execution -> outcome accept -> credit ledger`
- Foundation gate is enforced in both API and runtime paths.
- Recommendation application is side-effect safe and idempotent.
- Outcome credit charging remains single-charge idempotent.
- Operational evidence exists for each pilot run ID.
- No Sev-1 incidents in validation window.

## Push 1: Debt-Heal (Stability + Correctness)
### Scope
1. Eliminate false-success states in recommendation application.
2. Remove silent data-loss paths in outcome creation.
3. Close frontend stale-state gaps after completion.
4. Strengthen contract tests around new guardrails.
5. Document runbook checks for pilot operators.

### Work Items
1. Backend recommendation apply hardening.
2. Backend outcome ensure idempotency hardening (API + orchestrator).
3. Frontend completion refresh synchronization.
4. Add contract tests for new failure modes.
5. Update production tracker with required evidence IDs.

### Quality Gates
- `backend`: typecheck + integration tests green.
- `frontend`: lint + build green.
- No endpoint marks recommendation `applied` unless side effect succeeded.
- No generated outcome IDs can be returned unless persisted.

## Push 2: V2 Expansion (Capability + Operability)
### Scope
1. Runtime modularization from monolith orchestrator into services.
2. Realistic integration/E2E suite (staging-connected) for pilot path.
3. Launch Artifact Builder quality workflow + acceptance criteria checks.
4. Assertive coach quality metrics and recommendation efficacy instrumentation.
5. Billing/ledger reconciliation dashboards and alerting.

### Work Items
1. Extract `PlanningService`, `ExecutionService`, `CheckpointService`, `SecretsGateService`.
2. Add runtime parity comparator coverage for foundation/recommendation/outcome events.
3. Implement artifact quality checklist enforcement before completion.
4. Add recommendation acceptance-rate and cycle-time metrics.
5. Add operator-facing dashboards for mismatch/charge anomalies.

### Quality Gates
- Zero parity mismatches in validation window.
- >=80% internal runs accepted without manual backend intervention.
- Billing reconciliation mismatch rate = 0.
- SSE reconnect path proven across long-running sessions.

## Sequencing and Ownership
1. Push 1 first, fully verified before any V2 expansion merges.
2. Push 2 starts with runtime extraction and test realism, then product capability increments.
3. Every merged batch requires evidence attachments (run IDs + gate outputs).

## Current Session Execution (Started)
- Recommendation apply hardened with explicit failure returns and side-effect checks.
- Outcome ensure paths switched to `ON CONFLICT(task_id) DO NOTHING` idempotent persistence.
- Frontend completion flow now refreshes foundation/recommendations/billing after completion.
- Contract tests updated to enforce new safeguards.
