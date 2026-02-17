# Paid Pilot V1 Design (2026-02-17)

## Exact End Goal

Release a paid pilot runtime that is safe for real customer workflows with:

1. Runtime v2 dual-write deployed in staging and production.
2. Runtime v2 read mode at `shadow` with zero parity mismatches in validation windows.
3. Pilot operations evidence flow in place (run IDs, manifests, release evidence folders, rollback owners).
4. Authenticated smoke + synthetic alert proof captured as the final auth-track gate.

This is a paid pilot milestone, not a public beta launch.

## Scope for V1

- Single-user paid pilot accounts.
- Manual billing operations.
- Golden path: define -> execute -> decide -> deliver.
- Runtime moderate refactor:
  - orchestrator extraction boundary setup
  - persistence/event-model v2 additive schema
  - dual-write and shadow-read comparators
- Operational runbook and release-evidence hardening.

## Explicit Sequence Decision

Auth work is intentionally sequenced last in V1. Runtime stability, parity, and operations evidence are prioritized first.

## Out of Scope

- Self-serve Stripe billing.
- Broad collaboration redesign.
- Public beta onboarding automation.
- Large UI rebrand unrelated to pilot reliability.

## Reliability Envelope Design

### Runtime boundaries

- `PlanningService`
- `ExecutionService`
- `CheckpointService`
- `SecretsGateService`
- `RuntimePersistenceV1` + `RuntimePersistenceV2`
- `EventBusAdapter` preserving current SSE contract

### Data model contract (v2)

Each runtime event carries:

- `task_id`
- `sequence`
- `event_type`
- `payload_json`
- `created_at`

Each state write is idempotent and keyed to deterministic sequence progression.

### Compatibility model

- Additive migrations only for pilot window.
- Dual-write (v1 + v2) enabled by default.
- Read mode progression:
  - `off` -> `shadow` -> `canary` -> `full`
- Immediate rollback path:
  - flip read mode back to `off`/`shadow`
  - keep dual-write active for safety

## Friction Forecast and Mitigation

1. Persistence parity drift under real load.
Mitigation: deterministic sequencing, parity table, metric alarms, reversible read cutover.

2. Test realism can slow CI.
Mitigation: split fast suite from gated staging/prod-like validation suite.

3. Ops evidence discipline can decay.
Mitigation: run ID required for every pilot workflow and release smoke.

4. Auth validation tends to block final release.
Mitigation: leave auth as final gate and isolate token provisioning workstream.

## V1 Stopping Point Definition

V1 paid pilot is complete when all of the following are true:

1. 5 paying pilot customers onboarded.
2. 10 successful paid workflows total.
3. 0 Sev-1 incidents during those 10 workflows.
4. Production release evidence includes:
   - authenticated smoke manifest
   - synthetic alert proof path
   - parity mismatch evidence for runtime v2 window

## Execution Order (High Level)

1. Lock pilot gates and evidence IDs.
2. Deploy runtime v2 additive schema + dual-write path.
3. Run staging rollout, parity baseline, and health gates.
4. Run production rollout, parity baseline, and health gates.
5. Expand realistic runtime and recovery tests.
6. Harden pilot UX recovery states (SSE reconnect, checkpoint errors, secret gating prompts).
7. Final auth-track completion:
   - authenticated smoke
   - alert path proof
   - release gate signoff.
