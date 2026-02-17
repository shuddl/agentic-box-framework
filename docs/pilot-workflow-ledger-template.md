# Pilot Workflow Ledger Template

Use one row per completed workflow run.

| runId | customer | paidStatus | taskId | workflowType | startedAt (UTC) | completedAt (UTC) | outcome | severity | smokeEvidencePath | alertEvidencePath | parityStatus | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| smoke_20260217T000000Z | example-co | paid | task_abc123 | launch-artifact | 2026-02-17T00:00:00Z | 2026-02-17T00:15:00Z | success | none | docs/release-evidence/2026-02-17/production/smoke_20260217T000000Z/manifest.json | docs/release-evidence/2026-02-17/production/smoke_20260217T000000Z/synthetic-failure.json | match | initial pilot validation |

## Severity Values

- `none`
- `sev3`
- `sev2`
- `sev1`
