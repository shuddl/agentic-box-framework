# Paid Pilot Operations Runbook

## Exact End Goal

Pilot V1 is complete only when all of the following are true:

1. 5 paying pilot customers are onboarded.
2. 10 successful end-to-end workflows are completed.
3. Zero Sev-1 incidents occur during those 10 workflows.
4. Production evidence exists for smoke run, synthetic alert path, and runtime parity checks.

## Deployment Strategy (Phased)

1. **Phase A: Shadow Safety**
   - Keep legacy reads active.
   - Enable runtime v2 dual-write.
   - Set runtime read mode to `shadow`.
   - Require parity mismatch metrics to remain zero for pilot validation runs.

2. **Phase B: Canary Runtime Reads**
   - Enable `canary` read mode for a deterministic subset of tasks.
   - Monitor parity mismatch counters and workflow success rates.
   - Roll back to `shadow` immediately on parity mismatch spike.

3. **Phase C: Full Runtime Reads**
   - Promote to `full` only after clean canary evidence.
   - Keep dual-write and rollback capability active.

## Manual Billing SOP (V1)

1. Validate pilot customer acceptance criteria and use case fit.
2. Send pilot agreement and invoice manually.
3. Mark account as paid in pilot ledger (see template).
4. Record billing period start/end and renewal date.

## Onboarding Checklist (Per Pilot Customer)

1. Capture primary contact and escalation contact.
2. Confirm authentication method and access path.
3. Run one guided smoke workflow with run ID recorded.
4. Confirm secrets profile setup (providers required for pilot workflow).
5. Confirm human-approval path works end to end.

## Incident Drill Procedure

1. Trigger synthetic failure endpoint in staging and production.
2. Validate alert reception path (Cloudflare + Slack proof).
3. Record incident triage timestamps and owners.
4. Document time-to-detect and time-to-mitigate.

## Release Gate Evidence Requirements

Each release must include:

1. Smoke run `manifest.json` with `runId` and `taskId`.
2. Synthetic alert proof (`synthetic-failure.json` + Slack reference).
3. Runtime parity proof (`runtime_parity_mismatch_count = 0` for validation runs).
4. Pilot workflow ledger updated with outcome + severity.
