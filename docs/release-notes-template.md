# AgentBox Release Notes Template

## Release Metadata

- Date:
- Version/Tag:
- Release Owner:
- Rollback Owner:
- Environment(s): staging, production

## Scope

- Features shipped:
- Reliability/security changes:
- Migrations applied:

## Verification

- [ ] Staging smoke run complete
- [ ] Production smoke run complete
- [ ] Synthetic alert path validated (Cloudflare + Slack)
- [ ] CI suites green (lint/build/typecheck/E2E/integration)

Evidence links:
- Staging evidence:
- Production evidence:

## Known Risks

- Risk 1:
- Risk 2:

## Rollback Plan

1. Identify bad deployment ID.
2. Roll back worker deployment.
3. Validate rollback smoke tests.
4. Communicate incident resolution.
