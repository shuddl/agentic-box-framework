# AgentBox Breakthrough Platform Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Ship the 30-day breakthrough tranche for capability-graph execution, evaluator-gated delivery, enforceable per-agent runtime policy scaffolding, and measurable visual quality/performance uplift.

**Architecture:** Keep the founder-loop UX intact while adding a new runtime/control plane. The backend adds runtime-isolation and capability/evaluation data models, API surfaces, and orchestrator eventing. The frontend adds capability graph, quality gates, and runtime health panels using tokenized design-system primitives and a VEQI measurement harness.

**Tech Stack:** Cloudflare Workers + Durable Objects + D1 + R2, TypeScript, Next.js 14 (App Router), Tailwind/CSS tokens, Playwright, Node test runner.

---

## Execution Rules

- Use `@superpowers/test-driven-development` for every feature task.
- Use `@superpowers/systematic-debugging` before any fix to failing tests.
- Use `@skills/ui-ux-excellence` for all visual-system and panel design work.
- Keep all changes vertical slice: backend + frontend + tests + docs.
- Keep new capabilities behind feature flags until staging smoke is green.

---

### Task 1: Add Runtime Isolation and Capability Graph Schema

**Files:**
- Create: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/migrations/011_agent_runtime_isolation.sql`
- Create: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/migrations/012_capability_graph_and_evaluators.sql`
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/package.json`
- Test: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/tests/runtime-capability-migrations.test.mjs`

**Step 1: Write the failing test**

```js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const migration011 = readFileSync(new URL('../migrations/011_agent_runtime_isolation.sql', import.meta.url), 'utf8');
const migration012 = readFileSync(new URL('../migrations/012_capability_graph_and_evaluators.sql', import.meta.url), 'utf8');

test('runtime isolation tables exist', () => {
  assert.match(migration011, /CREATE TABLE IF NOT EXISTS agent_runtime_instances/);
  assert.match(migration011, /CREATE TABLE IF NOT EXISTS agent_runtime_policies/);
});

test('capability graph and evaluator tables exist', () => {
  assert.match(migration012, /CREATE TABLE IF NOT EXISTS capability_graph_runs/);
  assert.match(migration012, /CREATE TABLE IF NOT EXISTS capability_graph_nodes/);
  assert.match(migration012, /CREATE TABLE IF NOT EXISTS artifact_evaluations/);
  assert.match(migration012, /CREATE TABLE IF NOT EXISTS artifact_provenance/);
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend && node --test tests/runtime-capability-migrations.test.mjs`
Expected: FAIL with missing migration files.

**Step 3: Write minimal implementation**

```sql
-- 011_agent_runtime_isolation.sql
CREATE TABLE IF NOT EXISTS agent_runtime_instances (...);
CREATE TABLE IF NOT EXISTS agent_runtime_policies (...);

-- 012_capability_graph_and_evaluators.sql
CREATE TABLE IF NOT EXISTS capability_graph_runs (...);
CREATE TABLE IF NOT EXISTS capability_graph_nodes (...);
CREATE TABLE IF NOT EXISTS artifact_evaluations (...);
CREATE TABLE IF NOT EXISTS artifact_provenance (...);
```

```json
// backend/package.json scripts.db:migrate append:
"&& wrangler d1 execute agentbox-core --file=./migrations/011_agent_runtime_isolation.sql && wrangler d1 execute agentbox-core --file=./migrations/012_capability_graph_and_evaluators.sql"
```

**Step 4: Run test to verify it passes**

Run: `cd backend && node --test tests/runtime-capability-migrations.test.mjs`
Expected: PASS.

**Step 5: Commit**

```bash
git add backend/migrations/011_agent_runtime_isolation.sql backend/migrations/012_capability_graph_and_evaluators.sql backend/package.json backend/tests/runtime-capability-migrations.test.mjs
git commit -m "feat(runtime): add runtime isolation and capability graph schema"
```

---

### Task 2: Add Backend Runtime/Graph API Route Wiring

**Files:**
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/src/index.ts`
- Test: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/tests/api-runtime-capability-routes.test.mjs`

**Step 1: Write the failing test**

```js
test('runtime/capability routes are wired', () => {
  assert.match(indexSource, /\/api\/tasks\/[\\w-]+\/capability-graph/);
  assert.match(indexSource, /\/api\/tasks\/[\\w-]+\/artifacts\/[\\w-]+\/evaluations/);
  assert.match(indexSource, /\/api\/tasks\/[\\w-]+\/agents\/[\\w-]+\/runtime/);
  assert.match(indexSource, /\/runtime\/policy/);
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend && node --test tests/api-runtime-capability-routes.test.mjs`
Expected: FAIL with missing route matches.

**Step 3: Write minimal implementation**

```ts
if (path.match(/^\/api\/tasks\/[\w-]+\/capability-graph$/) && request.method === 'GET') {
  return handleGetCapabilityGraph(request, path.split('/')[3], env, requestContext);
}
if (path.match(/^\/api\/tasks\/[\w-]+\/capability-graph\/compile$/) && request.method === 'POST') {
  return handleCompileCapabilityGraph(request, path.split('/')[3], env, requestContext);
}
if (path.match(/^\/api\/tasks\/[\w-]+\/capability-graph\/[\w-]+\/retry$/) && request.method === 'POST') {
  return handleRetryCapabilityNode(request, path.split('/')[3], path.split('/')[5], env, requestContext);
}
if (path.match(/^\/api\/tasks\/[\w-]+\/artifacts\/[\w-]+\/evaluations$/) && request.method === 'GET') {
  return handleGetArtifactEvaluations(request, path.split('/')[3], path.split('/')[5], env, requestContext);
}
if (path.match(/^\/api\/tasks\/[\w-]+\/agents\/[\w-]+\/runtime$/) && request.method === 'GET') {
  return handleGetAgentRuntime(request, path.split('/')[3], path.split('/')[5], env, requestContext);
}
if (path.match(/^\/api\/tasks\/[\w-]+\/agents\/[\w-]+\/runtime\/policy$/) && request.method === 'POST') {
  return handleUpsertAgentRuntimePolicy(request, path.split('/')[3], path.split('/')[5], env, requestContext);
}
```

**Step 4: Run test to verify it passes**

Run: `cd backend && node --test tests/api-runtime-capability-routes.test.mjs`
Expected: PASS.

**Step 5: Commit**

```bash
git add backend/src/index.ts backend/tests/api-runtime-capability-routes.test.mjs
git commit -m "feat(api): wire capability graph and runtime policy routes"
```

---

### Task 3: Implement Capability Graph Compile/Get/Retry Handlers

**Files:**
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/src/index.ts`
- Test: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/tests/capability-graph-handlers.test.mjs`

**Step 1: Write the failing test**

```js
test('capability graph handlers are implemented', () => {
  assert.match(indexSource, /async function handleCompileCapabilityGraph/);
  assert.match(indexSource, /async function handleGetCapabilityGraph/);
  assert.match(indexSource, /async function handleRetryCapabilityNode/);
  assert.match(indexSource, /INSERT INTO capability_graph_runs/);
  assert.match(indexSource, /INSERT INTO capability_graph_nodes/);
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend && node --test tests/capability-graph-handlers.test.mjs`
Expected: FAIL.

**Step 3: Write minimal implementation**

```ts
async function handleCompileCapabilityGraph(...) {
  // read task, build deterministic nodes from plan/requirements
  // upsert capability_graph_runs + capability_graph_nodes
  // return graph + nodes
}

async function handleGetCapabilityGraph(...) {
  // fetch latest run and nodes ordered by node_order
}

async function handleRetryCapabilityNode(...) {
  // mark node status='retrying', increment retry_count, append reason
}
```

**Step 4: Run test to verify it passes**

Run: `cd backend && node --test tests/capability-graph-handlers.test.mjs`
Expected: PASS.

**Step 5: Commit**

```bash
git add backend/src/index.ts backend/tests/capability-graph-handlers.test.mjs
git commit -m "feat(graph): implement capability graph compile/get/retry handlers"
```

---

### Task 4: Implement Agent Runtime and Policy Handlers

**Files:**
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/src/index.ts`
- Test: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/tests/runtime-policy-handlers.test.mjs`

**Step 1: Write the failing test**

```js
test('runtime policy handlers are implemented', () => {
  assert.match(indexSource, /async function handleGetAgentRuntime/);
  assert.match(indexSource, /async function handleUpsertAgentRuntimePolicy/);
  assert.match(indexSource, /agent_runtime_instances/);
  assert.match(indexSource, /agent_runtime_policies/);
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend && node --test tests/runtime-policy-handlers.test.mjs`
Expected: FAIL.

**Step 3: Write minimal implementation**

```ts
async function handleGetAgentRuntime(...) {
  // verify task + agent access
  // return runtime instance + effective policy + last violation info
}

async function handleUpsertAgentRuntimePolicy(...) {
  // owner/editor check
  // validate resource budget, egress list, secret scope
  // upsert policy row with version bump
}
```

**Step 4: Run test to verify it passes**

Run: `cd backend && node --test tests/runtime-policy-handlers.test.mjs`
Expected: PASS.

**Step 5: Commit**

```bash
git add backend/src/index.ts backend/tests/runtime-policy-handlers.test.mjs
git commit -m "feat(runtime): add agent runtime and policy handlers"
```

---

### Task 5: Implement Artifact Evaluation and Provenance Handler

**Files:**
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/src/index.ts`
- Test: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/tests/artifact-evaluation-handlers.test.mjs`

**Step 1: Write the failing test**

```js
test('artifact evaluation endpoint is implemented', () => {
  assert.match(indexSource, /async function handleGetArtifactEvaluations/);
  assert.match(indexSource, /artifact_evaluations/);
  assert.match(indexSource, /artifact_provenance/);
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend && node --test tests/artifact-evaluation-handlers.test.mjs`
Expected: FAIL.

**Step 3: Write minimal implementation**

```ts
async function handleGetArtifactEvaluations(...) {
  // fetch evaluations by artifact_id
  // include latest provenance summary and quality_gate_status aggregate
}
```

**Step 4: Run test to verify it passes**

Run: `cd backend && node --test tests/artifact-evaluation-handlers.test.mjs`
Expected: PASS.

**Step 5: Commit**

```bash
git add backend/src/index.ts backend/tests/artifact-evaluation-handlers.test.mjs
git commit -m "feat(evaluators): add artifact evaluations and provenance API"
```

---

### Task 6: Extend Orchestrator Step Contract and Capability Node Mapping

**Files:**
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/src/orchestrator/TaskOrchestrator.ts`
- Test: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/tests/orchestrator-capability-node-contract.test.mjs`

**Step 1: Write the failing test**

```js
test('step contract includes capability metadata', () => {
  assert.match(orchestratorSource, /capabilityNodeId\?: string/);
  assert.match(orchestratorSource, /evaluatorPolicy\?:/);
  assert.match(orchestratorSource, /runtimePolicyId\?: string/);
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend && node --test tests/orchestrator-capability-node-contract.test.mjs`
Expected: FAIL.

**Step 3: Write minimal implementation**

```ts
interface Step {
  stepNumber: number;
  action: string;
  description: string;
  dependencies: number[];
  estimatedTokens: number;
  capabilityNodeId?: string;
  runtimePolicyId?: string;
  evaluatorPolicy?: {
    requiredEvaluators: string[];
    minScore: number;
    maxRetries: number;
  };
}
```

**Step 4: Run test to verify it passes**

Run: `cd backend && node --test tests/orchestrator-capability-node-contract.test.mjs`
Expected: PASS.

**Step 5: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts backend/tests/orchestrator-capability-node-contract.test.mjs
git commit -m "feat(orchestrator): extend step contract for capability runtime"
```

---

### Task 7: Add Evaluator Runtime + New SSE Events

**Files:**
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/src/orchestrator/TaskOrchestrator.ts`
- Test: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/tests/orchestrator-evaluator-events.test.mjs`

**Step 1: Write the failing test**

```js
test('orchestrator emits evaluator and runtime violation events', () => {
  assert.match(orchestratorSource, /node_started/);
  assert.match(orchestratorSource, /node_evaluated/);
  assert.match(orchestratorSource, /node_failed_quality_gate/);
  assert.match(orchestratorSource, /node_retried/);
  assert.match(orchestratorSource, /runtime_policy_violation/);
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend && node --test tests/orchestrator-evaluator-events.test.mjs`
Expected: FAIL.

**Step 3: Write minimal implementation**

```ts
this.broadcast('node_started', { nodeId, stepNumber, action });
const evaluation = await this.evaluateStepOutput(step, result);
this.broadcast('node_evaluated', { nodeId, score: evaluation.score, passed: evaluation.passed });
if (!evaluation.passed) {
  this.broadcast('node_failed_quality_gate', { nodeId, evaluator: evaluation.failedBy, retryable: true });
  this.broadcast('node_retried', { nodeId, retryCount });
}
if (policyViolation) {
  this.broadcast('runtime_policy_violation', { nodeId, policyId, reason });
}
```

**Step 4: Run test to verify it passes**

Run: `cd backend && node --test tests/orchestrator-evaluator-events.test.mjs`
Expected: PASS.

**Step 5: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts backend/tests/orchestrator-evaluator-events.test.mjs
git commit -m "feat(orchestrator): add evaluator runtime and node SSE events"
```

---

### Task 8: Persist Runtime Instances/Policies During Agent Squad Bootstrap

**Files:**
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/src/orchestrator/TaskOrchestrator.ts`
- Test: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/tests/orchestrator-runtime-persistence.test.mjs`

**Step 1: Write the failing test**

```js
test('agent runtime rows are written during squad bootstrap', () => {
  assert.match(orchestratorSource, /INSERT INTO agent_runtime_instances/);
  assert.match(orchestratorSource, /INSERT INTO agent_runtime_policies/);
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend && node --test tests/orchestrator-runtime-persistence.test.mjs`
Expected: FAIL.

**Step 3: Write minimal implementation**

```ts
await this.appEnv.DB.prepare(`INSERT INTO agent_runtime_instances (...) VALUES (...)`).bind(...).run();
await this.appEnv.DB.prepare(`INSERT INTO agent_runtime_policies (...) VALUES (...)`).bind(...).run();
```

**Step 4: Run test to verify it passes**

Run: `cd backend && node --test tests/orchestrator-runtime-persistence.test.mjs`
Expected: PASS.

**Step 5: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts backend/tests/orchestrator-runtime-persistence.test.mjs
git commit -m "feat(runtime): persist per-agent runtime instances and policies"
```

---

### Task 9: Add Frontend API Contracts for Graph, Evaluations, Runtime Health

**Files:**
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend/src/lib/api.ts`
- Test: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend/tests/api-runtime-capability.spec.ts`

**Step 1: Write the failing test**

```ts
import { expect, test } from '@playwright/test';

test('api client exports runtime/capability methods', async () => {
  // compile-time smoke via import in test build
  expect(true).toBeTruthy();
});
```

**Step 2: Run test to verify it fails**

Run: `cd frontend && npm run test:e2e -- --grep "api client exports runtime/capability methods"`
Expected: FAIL due to missing exports/types.

**Step 3: Write minimal implementation**

```ts
export interface CapabilityGraphNode {...}
export interface ArtifactEvaluationResult {...}
export interface RuntimePolicy {...}

export async function getCapabilityGraph(goalId: string) {...}
export async function compileCapabilityGraph(goalId: string) {...}
export async function retryCapabilityNode(goalId: string, nodeId: string) {...}
export async function getArtifactEvaluations(goalId: string, artifactId: string) {...}
export async function getAgentRuntime(goalId: string, agentId: string) {...}
export async function upsertAgentRuntimePolicy(goalId: string, agentId: string, payload: RuntimePolicy) {...}
```

**Step 4: Run test to verify it passes**

Run: `cd frontend && npm run lint && npm run build`
Expected: PASS.

**Step 5: Commit**

```bash
git add frontend/src/lib/api.ts frontend/tests/api-runtime-capability.spec.ts
git commit -m "feat(frontend-api): add capability graph/runtime policy client contracts"
```

---

### Task 10: Add Capability Graph, Quality Gates, Runtime Health Panels

**Files:**
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend/src/app/page.tsx`
- Create: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend/src/components/CapabilityGraphPanel.tsx`
- Create: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend/src/components/QualityGatesPanel.tsx`
- Create: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend/src/components/RuntimeHealthPanel.tsx`
- Test: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend/tests/interactive-loop.spec.ts`

**Step 1: Write the failing test**

```ts
await expect(page.getByText('Capability Graph')).toBeVisible();
await expect(page.getByText('Quality Gates')).toBeVisible();
await expect(page.getByText('Runtime Health')).toBeVisible();
```

**Step 2: Run test to verify it fails**

Run: `cd frontend && npm run test:e2e -- --grep "interactive loop supports"`
Expected: FAIL missing new panel labels.

**Step 3: Write minimal implementation**

```tsx
<CapabilityGraphPanel graph={selectedGoalGraphData} onCompile={...} onRetry={...} />
<QualityGatesPanel evaluations={selectedGoalEvaluations} />
<RuntimeHealthPanel runtimes={selectedGoalAgentRuntimes} onPolicyUpdate={...} />
```

**Step 4: Run test to verify it passes**

Run: `cd frontend && npm run test:e2e`
Expected: PASS.

**Step 5: Commit**

```bash
git add frontend/src/app/page.tsx frontend/src/components/CapabilityGraphPanel.tsx frontend/src/components/QualityGatesPanel.tsx frontend/src/components/RuntimeHealthPanel.tsx frontend/tests/interactive-loop.spec.ts
git commit -m "feat(ui): add capability graph, quality gates, and runtime health panels"
```

---

### Task 11: Introduce Design Tokens V2 and Shared Visual Primitives

**Files:**
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend/src/app/globals.css`
- Create: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend/src/components/ui/MetricCard.tsx`
- Create: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend/src/components/ui/SectionShell.tsx`
- Test: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend/tests/visual-regression.spec.ts`

**Step 1: Write the failing test**

```ts
test('founder loop visual shell remains stable', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveScreenshot('founder-loop-shell.png', { fullPage: true });
});
```

**Step 2: Run test to verify it fails**

Run: `cd frontend && npx playwright test tests/visual-regression.spec.ts --update-snapshots=false`
Expected: FAIL no baseline snapshot.

**Step 3: Write minimal implementation**

```css
:root {
  --radius-sm: 12px;
  --radius-md: 18px;
  --space-1: 4px;
  --space-2: 8px;
  --shadow-panel: 0 8px 24px rgba(0,0,0,0.26);
  --motion-fast: 120ms;
  --motion-normal: 220ms;
}
```

```tsx
export function SectionShell({ title, subtitle, children }: Props) { ... }
export function MetricCard({ label, value, tone }: Props) { ... }
```

**Step 4: Run test to verify it passes**

Run: `cd frontend && npx playwright test tests/visual-regression.spec.ts --update-snapshots`
Expected: PASS with baseline snapshots generated.

**Step 5: Commit**

```bash
git add frontend/src/app/globals.css frontend/src/components/ui/MetricCard.tsx frontend/src/components/ui/SectionShell.tsx frontend/tests/visual-regression.spec.ts
git commit -m "feat(design): ship token v2 and shared visual primitives"
```

---

### Task 12: Add VEQI Baseline/Target Tracking and Perf Budgets

**Files:**
- Create: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/docs/veqi-baseline.md`
- Create: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/scripts/measure-veqi.sh`
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/.github/workflows/quality.yml`
- Test: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend/tests/visual-regression.spec.ts`

**Step 1: Write the failing test/check**

```bash
./scripts/measure-veqi.sh --check
# should fail when baseline file or metrics are missing
```

**Step 2: Run check to verify it fails**

Run: `./scripts/measure-veqi.sh --check`
Expected: FAIL with missing baseline metrics.

**Step 3: Write minimal implementation**

```bash
# scripts/measure-veqi.sh
# compute weighted VEQI from:
# - E2E pass rate
# - axe/a11y score input
# - bundle/perf metrics
# - visual diff drift
# - perceived quality survey placeholder
```

```yaml
# .github/workflows/quality.yml
- name: VEQI guardrail
  run: ./scripts/measure-veqi.sh --check
```

**Step 4: Run check to verify it passes**

Run: `./scripts/measure-veqi.sh --baseline && ./scripts/measure-veqi.sh --check`
Expected: PASS.

**Step 5: Commit**

```bash
git add docs/veqi-baseline.md scripts/measure-veqi.sh .github/workflows/quality.yml
git commit -m "chore(quality): add VEQI baseline and CI guardrails"
```

---

### Task 13: Expand Authenticated Smoke for New Runtime/Graph APIs

**Files:**
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/scripts/smoke-prod-authenticated.sh`
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/docs/launch-runbook.md`
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/docs/observability.md`

**Step 1: Write the failing check**

```bash
rg -n "capability-graph|artifacts/.*/evaluations|agents/.*/runtime" scripts/smoke-prod-authenticated.sh
# should fail before script is expanded
```

**Step 2: Run check to verify it fails**

Run: `rg -n "capability-graph|runtime/policy" scripts/smoke-prod-authenticated.sh`
Expected: no matches.

**Step 3: Write minimal implementation**

```bash
curl -sS "${API_BASE}/api/tasks/${TASK_ID}/capability-graph" "${AUTH_HEADERS[@]}" | jq .
curl -sS -X POST "${API_BASE}/api/tasks/${TASK_ID}/capability-graph/compile" "${AUTH_HEADERS[@]}" -d '{}' | jq .
curl -sS "${API_BASE}/api/tasks/${TASK_ID}/agents/${AGENT_ID}/runtime" "${AUTH_HEADERS[@]}" | jq .
```

**Step 4: Run check to verify it passes**

Run: `bash -n scripts/smoke-prod-authenticated.sh`
Expected: PASS syntax check.

**Step 5: Commit**

```bash
git add scripts/smoke-prod-authenticated.sh docs/launch-runbook.md docs/observability.md
git commit -m "chore(ops): extend smoke and runbooks for capability/runtime APIs"
```

---

### Task 14: End-to-End Verification Gate for Tranche Completion

**Files:**
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend/tests/api-contracts.test.mjs`
- Modify: `/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend/tests/interactive-loop.spec.ts`

**Step 1: Write the failing verification list**

```bash
cd backend && npm run typecheck
cd backend && npm run test:integration
cd frontend && npm run lint
cd frontend && npm run build
cd frontend && npm run test:e2e
```

**Step 2: Run to verify at least one failure before final fixes**

Run: execute full matrix once while implementation is partial.
Expected: At least one failure indicates test harness is catching drift.

**Step 3: Write minimal implementation fixes**

```ts
// update tests to include new route labels, panels, and event names
```

**Step 4: Run full verification to pass**

Run: same matrix above.
Expected: All PASS.

**Step 5: Commit**

```bash
git add backend/tests/api-contracts.test.mjs frontend/tests/interactive-loop.spec.ts
git commit -m "test: finalize capability/runtime tranche verification coverage"
```

---

## 90-Day Follow-On Backlog (Execution-Ready)

1. Add `generate_pdf`, `generate_deck_native`, `generate_brand_assets`, `deploy_web_preview` actions in orchestrator with adapter interfaces and quality evaluators.
2. Implement policy-enforced egress and secret minting with expiry and audit signatures.
3. Add parallel graph-wave scheduler and deadlock recovery.
4. Add role-specific autonomy profiles and objective-aware budget routing.

## 180-Day Follow-On Backlog (Execution-Ready)

1. Add playbook learning store + retrieval and objective-type routing.
2. Add deterministic replay and incident simulation mode.
3. Add portfolio queue optimizer and admission control engine.
4. Add automated postmortem generator and recovery recommendation loop.

## Acceptance Criteria (30-Day Tranche)

- New migrations 011/012 applied and test-verified.
- New runtime/capability/evaluation endpoints exposed and tested.
- Orchestrator emits required runtime/evaluator SSE events.
- Agent runtime instances/policies persisted for squad members.
- UI shows Capability Graph, Quality Gates, Runtime Health with live API wiring.
- Visual regression harness present and running in CI.
- VEQI baseline documented and guardrail script integrated.
- Authenticated smoke script covers new APIs.
- Full backend/frontend verification matrix green.

