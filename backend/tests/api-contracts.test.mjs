import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const indexSource = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
const orchestratorSource = readFileSync(new URL('../src/orchestrator/TaskOrchestrator.ts', import.meta.url), 'utf8');
const envSource = readFileSync(new URL('../src/env.ts', import.meta.url), 'utf8');
const migration005 = readFileSync(new URL('../migrations/005_interactive_loop.sql', import.meta.url), 'utf8');
const migration006 = readFileSync(new URL('../migrations/006_launch_hardening.sql', import.meta.url), 'utf8');
const migration007 = readFileSync(new URL('../migrations/007_agent_force.sql', import.meta.url), 'utf8');
const migration008 = readFileSync(new URL('../migrations/008_agent_os_runtime.sql', import.meta.url), 'utf8');
const migration009 = readFileSync(new URL('../migrations/009_analytics_read_models.sql', import.meta.url), 'utf8');
const migration010 = readFileSync(new URL('../migrations/010_task_collab_invites.sql', import.meta.url), 'utf8');
const migration013 = readFileSync(new URL('../migrations/013_stage2_mvp_contracts.sql', import.meta.url), 'utf8');
const stage2Source = readFileSync(new URL('../src/stage2/routes.ts', import.meta.url), 'utf8');
const backendStage2Contracts = readFileSync(new URL('../src/stage2/contracts.ts', import.meta.url), 'utf8');
const frontendStage2Contracts = readFileSync(new URL('../../frontend/src/lib/stage2-contracts.ts', import.meta.url), 'utf8');

test('deliverables and sandbox APIs are wired', () => {
  assert.ok(indexSource.includes('handleListTaskDeliverables('));
  assert.ok(indexSource.includes('handleSandboxStatus('));
  assert.ok(indexSource.includes('handleSandboxReconcile('));
  assert.ok(indexSource.includes('handleSandboxTeardown('));
});

test('task collaboration and interactive loop routes are present', () => {
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/comments$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/replan$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/deliverables$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/agents$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/objective$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/collaborators$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/collaborators\\/invite$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/collaborators\\/[\\w-]+\\/accept$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/collaborators\\/[\\w-]+\\/revoke$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/collaborators\\/[^/]+$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/collaborators\\/invites$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/collaborators\\/invites\\/[^/]+\\/accept$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/collaborators\\/invites\\/[^/]+\\/revoke$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/graph$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/graph\\/decompose$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/memory$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/memory\\/retention$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/messages$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/messages\\/replay$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/coordinator$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/costs$/)'));
  assert.ok(indexSource.includes('/api/human-tasks'));
});

test('synthetic alert and analytics endpoints are present', () => {
  assert.match(indexSource, /\/api\/ops\/synthetic-failure/);
  assert.match(indexSource, /\/api\/ops\/metrics\/runtime-parity/);
  assert.match(indexSource, /\/api\/ops\/metrics\/reliability/);
  assert.match(indexSource, /\/api\/analytics\/events/);
  assert.match(indexSource, /\/api\/analytics\/funnel/);
  assert.match(indexSource, /\/api\/analytics\/retention/);
  assert.match(indexSource, /\/api\/analytics\/errors/);
  assert.match(indexSource, /OPS_TRIGGER_TOKEN/);
});

test('interactive loop schema exists', () => {
  assert.match(migration005, /CREATE TABLE IF NOT EXISTS task_comments/);
  assert.match(migration005, /CREATE TABLE IF NOT EXISTS task_checkpoints/);
  assert.match(migration005, /CREATE TABLE IF NOT EXISTS user_secret_profiles/);
});

test('launch hardening schema exists', () => {
  assert.match(migration006, /CREATE TABLE IF NOT EXISTS operational_metrics/);
  assert.match(migration006, /CREATE TABLE IF NOT EXISTS sandbox_lifecycle_events/);
  assert.match(migration006, /CREATE TABLE IF NOT EXISTS alert_validation_events/);
  assert.match(migration006, /CREATE TABLE IF NOT EXISTS analytics_events/);
  assert.match(migration006, /CREATE TABLE IF NOT EXISTS task_collaborators/);
});

test('agent force schema exists', () => {
  assert.match(migration007, /CREATE TABLE IF NOT EXISTS task_agents/);
  assert.match(migration007, /CREATE TABLE IF NOT EXISTS task_objective_iterations/);
});

test('agent os runtime schema exists', () => {
  assert.match(migration008, /CREATE TABLE IF NOT EXISTS task_graphs/);
  assert.match(migration008, /CREATE TABLE IF NOT EXISTS task_graph_nodes/);
  assert.match(migration008, /CREATE TABLE IF NOT EXISTS agent_memory_entries/);
  assert.match(migration008, /CREATE TABLE IF NOT EXISTS agent_messages/);
  assert.match(migration008, /CREATE TABLE IF NOT EXISTS coordinator_events/);
  assert.match(migration008, /CREATE TABLE IF NOT EXISTS task_cost_events/);
  assert.match(migration008, /CREATE TABLE IF NOT EXISTS secret_audit_events/);
});

test('analytics read model schema exists', () => {
  assert.match(migration009, /CREATE VIEW IF NOT EXISTS analytics_funnel_events/);
  assert.match(migration009, /CREATE VIEW IF NOT EXISTS analytics_error_events/);
});

test('task collaborator invite schema exists', () => {
  assert.match(migration010, /CREATE TABLE IF NOT EXISTS task_collaborator_invites/);
  assert.match(migration010, /idx_task_collab_invites_pending_unique/);
});

test('stage 2 MVP schema exists', () => {
  assert.match(migration013, /CREATE TABLE IF NOT EXISTS stage2_shopify_connections/);
  assert.match(migration013, /CREATE TABLE IF NOT EXISTS stage2_studio_sessions/);
  assert.match(migration013, /CREATE TABLE IF NOT EXISTS stage2_render_jobs/);
  assert.match(migration013, /CREATE TABLE IF NOT EXISTS stage2_publish_jobs/);
  assert.match(migration013, /idx_stage2_render_jobs_idempotency/);
  assert.match(migration013, /idx_stage2_publish_jobs_idempotency/);
});

test('stage 2 routes are wired in dedicated handler', () => {
  assert.match(stage2Source, /STAGE2_ROUTE_MAP\.shopifyConnection/);
  assert.match(stage2Source, /STAGE2_ROUTE_MAP\.shopifyConnectStart/);
  assert.match(stage2Source, /STAGE2_ROUTE_MAP\.shopifyProducts/);
  assert.match(stage2Source, /STAGE2_ROUTE_MAP\.studioSessions/);
  assert.match(stage2Source, /STAGE2_ROUTE_MAP\.renders/);
  assert.match(stage2Source, /STAGE2_ROUTE_MAP\.publishShopify/);
  assert.match(indexSource, /handleStage2Route/);
});

test('stage 2 frontend and backend contract route maps stay in sync', () => {
  const backendRoutes = backendStage2Contracts.match(/'\/api\/[^']+'/g) || [];
  const frontendRoutes = frontendStage2Contracts.match(/'\/api\/[^']+'/g) || [];
  assert.deepEqual(backendRoutes.sort(), frontendRoutes.sort());
});

test('orchestrator emits required runtime events', () => {
  assert.match(orchestratorSource, /checkpoint_reached/);
  assert.match(orchestratorSource, /comment_queued/);
  assert.match(orchestratorSource, /replan_applied/);
  assert.match(orchestratorSource, /secrets_missing/);
  assert.match(orchestratorSource, /demo_stage_ready/);
  assert.match(orchestratorSource, /coordinator_status/);
  assert.match(orchestratorSource, /coordinator_escalation/);
  assert.match(orchestratorSource, /foundation_state/);
  assert.match(orchestratorSource, /coach_recommendation/);
  assert.match(orchestratorSource, /momentum_nudge/);
  assert.match(orchestratorSource, /outcome_charge_preview/);
  assert.match(orchestratorSource, /outcome_charged/);
});

test('foundation, recommendation, mobile, and billing endpoints are wired', () => {
  assert.ok(indexSource.includes('/api/foundation-packs'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/foundation-pack$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/foundation-pack\\/approve$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/recommendations\\/[\\w-]+$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/recommendations\\/[\\w-]+\\/apply$/)'));
  assert.ok(indexSource.includes('/api/mobile/projects'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/mobile\\/projects\\/[\\w-]+\\/build$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/mobile\\/projects\\/[\\w-]+\\/status$/)'));
  assert.ok(indexSource.includes('/api/billing/credits'));
  assert.ok(indexSource.includes('/api/billing/ledger'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/outcomes\\/[\\w-]+\\/accept$/)'));
});

test('recommendation apply flow validates side effects before marking applied', () => {
  assert.match(indexSource, /Foundation pack not found for approval/);
  assert.match(indexSource, /Recommendation is missing an outcome id/);
  assert.match(indexSource, /Outcome not found for acceptance/);
  assert.match(indexSource, /Recommendation produced no side effects/);
});

test('outcome creation paths use task-level idempotency guard', () => {
  assert.match(indexSource, /ON CONFLICT\(task_id\) DO NOTHING/);
  assert.match(orchestratorSource, /ON CONFLICT\(task_id\) DO NOTHING/);
});

test('orchestrator supports expanded action palette', () => {
  assert.match(orchestratorSource, /deep_research/);
  assert.match(orchestratorSource, /web_scrape/);
  assert.match(orchestratorSource, /backend_implementation/);
  assert.match(orchestratorSource, /growth_experiment/);
  assert.match(orchestratorSource, /build_presentation/);
  assert.match(orchestratorSource, /generate_pdf/);
  assert.match(orchestratorSource, /generate_deck_native/);
  assert.match(orchestratorSource, /generate_brand_assets/);
  assert.match(orchestratorSource, /mobile_release/);
});

test('orchestrator includes anthropic circuit breaker protections', () => {
  assert.match(orchestratorSource, /anthropicCircuitState/);
  assert.match(orchestratorSource, /ensureAnthropicCircuitReady/);
  assert.match(orchestratorSource, /recordAnthropicCircuitFailure/);
  assert.match(orchestratorSource, /anthropic_circuit_open/);
  assert.match(orchestratorSource, /half_open/);
});

test('access auth guardrails are enforced in source', () => {
  assert.match(indexSource, /Missing Cloudflare Access JWT assertion/);
  assert.match(indexSource, /Missing Access verification configuration/);
  assert.match(indexSource, /Invalid Cloudflare Access token/);
  assert.match(indexSource, /ACCESS_TEAM_DOMAIN/);
  assert.match(indexSource, /ACCESS_AUDIENCE/);
});

test('clerk auth guardrails are enforced in source', () => {
  assert.match(indexSource, /ENABLE_CLERK_AUTH/);
  assert.match(indexSource, /verifyClerkJwt/);
  assert.match(indexSource, /CLERK_JWKS_URL/);
  assert.match(indexSource, /Missing Authorization bearer token/);
  assert.match(indexSource, /Invalid Clerk bearer token/);
});

test('CORS and required response headers are configured', () => {
  assert.match(indexSource, /Access-Control-Allow-Origin/);
  assert.match(indexSource, /Access-Control-Allow-Methods/);
  assert.match(indexSource, /Access-Control-Allow-Headers/);
  assert.match(indexSource, /cf-access-jwt-assertion/);
});

test('auth flow is inside request guard to preserve CORS on auth failures', () => {
  assert.match(indexSource, /let requestContext: RequestContext = \{ userId: 'unknown' \};/);
  assert.match(indexSource, /try \{\s*const auth = await requireAuth/s);
  assert.match(indexSource, /return json\(request, env, \{ error: auth\.error \|\| 'Unauthorized' \}, auth\.status \|\| 401\);/);
});

test('fatal request guard emits CORS-safe fallback responses', () => {
  assert.match(indexSource, /fatal_request_error/);
  assert.match(indexSource, /resolveAllowedOrigin\(origin, allowedOrigins\) \|\| '\*'/);
  assert.match(indexSource, /Access-Control-Allow-Origin/);
});

test('secret requirement validation exists for provider list', () => {
  assert.match(indexSource, /Unsupported provider in requirements/);
  assert.match(indexSource, /SECRET_PROVIDERS/);
  assert.match(indexSource, /\/api\/secrets\/status/);
  assert.match(indexSource, /\/api\/secrets\/audit/);
  assert.match(indexSource, /\/api\/secrets\/audit\/export/);
  assert.match(indexSource, /\/api\/secrets/);
});

test('collaboration invite and retention schema exists', () => {
  assert.match(migration014, /CREATE TABLE IF NOT EXISTS task_collaboration_invites/);
  assert.match(migration015, /CREATE TABLE IF NOT EXISTS task_memory_retention_policies/);
  assert.match(migration015, /CREATE TABLE IF NOT EXISTS task_message_replays/);
});

test('task role hierarchy enforcement helpers are present', () => {
  assert.match(indexSource, /TASK_ROLE_RANK/);
  assert.match(indexSource, /requireTaskAccessRole/);
  assert.match(indexSource, /hasTaskRole/);
});

test('CORS origin matching supports Pages preview domains and wildcard entries', () => {
  assert.match(envSource, /isPagesPreviewMatch/);
  assert.match(envSource, /\.pages\.dev/);
  assert.match(envSource, /\*\\\./);
  assert.match(envSource, /resolveAllowedOrigin/);
  assert.match(indexSource, /resolveAllowedOrigin/);
  assert.match(orchestratorSource, /resolveAllowedOrigin/);
});
