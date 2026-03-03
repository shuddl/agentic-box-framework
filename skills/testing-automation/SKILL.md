---
name: testing-automation
description: Build and enforce automated quality gates across contract, integration, end-to-end, and soak testing with CI blocking policies.
---

# SKILL: Testing Automation

## Purpose
Prevent regressions by turning requirements into executable tests that block unsafe merges and surface production risk early.

## When to Load
Use for any feature affecting APIs, permissions, orchestration behavior, UI flows, billing, or deployment safety.

## Prerequisites
- Deterministic test data setup/teardown.
- CI workflow capable of running backend and frontend suites.
- Baseline smoke scenarios defined for staging/production.
- Load `deployment` when tests are release gates.

## Architecture Pattern
Adopt a layered pyramid: contract tests, behavior integration tests, E2E founder-loop tests, then soak/recovery tests.

```bash
# Backend
npm --prefix backend run typecheck
npm --prefix backend run test:integration

# Frontend
npm --prefix frontend run lint
npm --prefix frontend run build
npm --prefix frontend run test:e2e
```

```yaml
# .github/workflows/ci.yml (pattern)
- name: Backend tests
  run: npm --prefix backend run test:integration
- name: Frontend tests
  run: npm --prefix frontend run test:e2e
- name: Fail on critical regressions
  run: test -f reports/critical-passed.flag
```

```ts
// Behavior-level contract pattern
it('blocks viewer from write endpoints', async () => {
  const res = await api.post(`/api/tasks/${taskId}/graph/decompose`, body, viewerToken);
  expect(res.status).toBe(404);
});
```

## Anti-Patterns
- Route-presence tests without response behavior assertions.
- E2E tests that mock away all critical backend state transitions.
- CI configured as non-blocking for critical suites.
- Snapshot-heavy UI tests with no intent assertions.
- Ignoring flaky tests instead of fixing determinism.

## Quality Gate
- [ ] New endpoints have request validation and response behavior tests.
- [ ] Permission matrix is tested across owner/editor/viewer where applicable.
- [ ] Critical user journeys have deterministic E2E coverage.
- [ ] Stuck-loop/retry/escalation logic has failure-path tests.
- [ ] Soak/recovery tests run on long-cycle orchestration paths.
- [ ] CI blocks merges on critical suite failures.

## Reference Examples
- Stripe API contract testing discipline.
- Playwright best practices for deterministic E2E.
- Google SRE guidance on release criteria and canary checks.

## Iteration Protocol
1. If tests are flaky, fix clock/network/data determinism before adding more assertions.
2. If failures are noisy, prioritize high-severity regressions and tighten diagnostics.
3. If runtime is too slow, parallelize suites and cache dependencies before reducing coverage.
4. If incidents escape tests, add regression tests tied to incident root causes.
5. Escalate when production-risk scenarios cannot be reliably reproduced in CI.
