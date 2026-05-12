import { TaskOrchestrator } from './orchestrator/TaskOrchestrator';
import { CollaborationDO } from './collaboration-do';
import type { AppEnv, GoalType } from './env';
import { parseAllowedOrigins, resolveAllowedOrigin } from './env';
import {
  CORS_METHODS,
  CORS_HEADERS,
  withCors,
  json,
  readJsonBody,
  parseJson,
  API_BASE_FROM_REQUEST,
} from './utils/response';
import {
  resolveTaskAccess,
  hasTaskRole,
  requireTaskAccessRole,
  type TaskAccessRole,
} from './utils/access';
import { handleStage2Route } from './stage2/routes';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { createStripeService } from './stripe-service';
import { generateShareToken, hashViewer, isExpired, detectForwarded } from './share-links';
import { decryptSecret, importSecretsKey, bytesToBase64, base64ToBytes } from './crypto/secrets';
import type { ShareLinkRow } from './share-links';
import type { SlideSpec } from './presentations/types';
import {
  handleSetCustomDomain as routeSetCustomDomain,
  handleGetCustomDomain as routeGetCustomDomain,
  handleDeleteCustomDomain as routeDeleteCustomDomain,
} from './routes/custom-domains';
// DNS auto-verification for custom domains
import {
  verifyPendingDomains,
  verifySingleDomain,
} from '../../features/custom-domains/backend/dns-verifier';
// Platform admin dashboard routes
import { handleAdmin } from './routes/admin';
// Structured metrics — fire-and-forget event recording for admin dashboard
import { recordMetric, queryMetrics, queryMetricTimeSeries } from './observability/structured-metrics';
// Extracted domain route handlers
import {
  handleGetSecretStatus,
  handleUpsertSecret,
  handleDeleteSecret,
  handleGetSecretAuditEvents,
  SECRET_PROVIDERS,
  type SecretProvider,
} from './routes/secrets';
import {
  handleAnalyticsEvents,
  handleAnalyticsFunnel,
  handleAnalyticsRetention,
  handleAnalyticsErrors,
} from './routes/analytics';
import {
  handleListPreviews,
  handleGetPreview,
  handleDeletePreview,
  handleUpdatePreview,
  handleServePreview,
} from './routes/previews';
// M7 — Admin control system
import {
  isAdmin,
  getAdminStats,
  listAdminUsers,
  listAdminTasks,
} from '../../features/admin/backend/admin-service';
// Onboarding tracking
import { getOnboardingStatus, completeOnboarding } from '../../features/onboarding/backend/onboarding-service';
// M2.1 — Email preference service (Wave 2B)
import { getUserPreferences, updatePreferences } from '../../features/email/backend/email-service';
// M2.2 / M5 — Background job queue (Wave 2B)
import { listJobs, getJobStats, processNextBatch } from '../../features/jobs/backend/job-queue';
// M4 — Growth experiments (Wave 3B)
import { listExperiments, updateExperimentStatus, getExperimentAdKit } from '../../features/growth/backend/routes';
// M5 — Operate runbook (Wave 3B)
import { getRunbook, triggerRunbookGeneration } from '../../features/operate/backend/routes';
// M6.1 — Marketplace listings + installs (Wave 4B)
import { listListings, getListing, installListing, getUserInstalls } from '../../features/marketplace/backend/routes';
// M3 — Billing (per-build pricing)
import {
  getOrCreateSubscription,
  createBillingPortalSession,
  getBillingAccess,
} from '../../features/payments/backend/subscription-service';
// M9.3 — Per-agent billing
import {
  enableAgentBilling,
  disableAgentBilling,
  getAgentSubscription,
  type AgentPlanType,
} from '../../features/payments/backend/agent-billing';
// Observability — structured event logging to D1
import { logMetric, logSandboxEvent, logSecretAuditEvent } from './observability/metrics';
// Smoke test runner — used by POST /api/admin/smoke-test
import { runSmokeTests } from '../../features/smoke-test/backend/smoke-test-runner';
// Observability — structured metrics are imported alongside recordMetric above
// Security middleware — per-isolate rate limiting
import { API_RATE_LIMITS } from './middleware/rate-limiter';

export type Env = AppEnv;

export { TaskOrchestrator, CollaborationDO };

// CORS constants, response helpers, and request utilities are now in ./utils/response.ts

interface RequestContext {
  userId: string;
}

type CheckpointMode = 'phase' | 'milestone';
type CommentIntent = 'note' | 'change_request';
// TaskAccessRole now imported from ./utils/access
type CollaboratorInviteStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

interface AuthResult {
  ok: boolean;
  userId?: string;
  status?: number;
  error?: string;
}

const GOAL_TYPES: GoalType[] = ['build', 'grow', 'operate', 'custom', 'pitch_deck', 'plan_only'];
const CHECKPOINT_MODES: CheckpointMode[] = ['phase', 'milestone'];
// SECRET_PROVIDERS, SecretProvider now imported from ./routes/secrets
// ANALYTICS_FUNNEL_STEPS now in ./routes/analytics
// TASK_ROLE_RANK now imported from ./utils/access
const ACCESS_CERTS_PATH = '/cdn-cgi/access/certs';
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const startTime = Date.now();
    const url = new URL(request.url);
    const path = url.pathname;

    // Request logging
    console.log('incoming_request', {
      method: request.method,
      path,
      origin: request.headers.get('Origin'),
      hasAuth: !!request.headers.get('Authorization'),
      contentType: request.headers.get('Content-Type'),
    });

    if (request.method === 'OPTIONS') {
      return withCors(request, env, new Response(null, { status: 204 }));
    }

    // ── Rate limiting ────────────────────────────────────────────────────
    // Select the appropriate rate-limit tier based on the request path.
    // For pre-auth routes we key on IP + User-Agent; after authentication
    // succeeds the key is refined to the verified user ID (see below).
    const rateLimitTier =
      path.startsWith('/api/image/generate') ||
      path.startsWith('/api/video/generate') ||
      path.match(/\/generate-video$/) ||
      path.match(/\/runbook\/generate$/) ||
      (path === '/api/tasks' && request.method === 'POST')
        ? 'generation'
        : path === '/api/webhooks/stripe' || path.match(/^\/api\/share-links\//)
          ? 'auth'
          : 'standard';

    // Build a pre-auth rate-limit key from the client IP and User-Agent.
    const clientIp =
      request.headers.get('CF-Connecting-IP') ||
      request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
      'unknown-ip';
    const clientUa = request.headers.get('User-Agent') || 'unknown-ua';
    const preAuthKey = `${clientIp}:${clientUa}`;
    const rateLimiter = API_RATE_LIMITS[rateLimitTier];
    const rlResult = rateLimiter.check(preAuthKey);

    if (!rlResult.allowed) {
      console.warn('rate_limit_exceeded', { key: preAuthKey, tier: rateLimitTier, retryAfterMs: rlResult.retryAfterMs });
      const retryAfterSec = Math.ceil((rlResult.retryAfterMs ?? 1000) / 1000);
      return withCors(
        request,
        env,
        new Response(
          JSON.stringify({ error: 'Too many requests', retryAfterSec }),
          {
            status: 429,
            headers: {
              'Content-Type': 'application/json',
              'Retry-After': String(retryAfterSec),
              'X-RateLimit-Remaining': '0',
            },
          },
        ),
      );
    }

    // Stripe webhook — must be before auth middleware (webhooks don't carry user auth)
    if (path === '/api/webhooks/stripe' && request.method === 'POST') {
      return handleStripeWebhook(request, env);
    }

    // Share link events — must be before auth (anonymous viewers post events via share token)
    if (path.match(/^\/api\/share-links\/[\w]+\/events$/) && request.method === 'POST') {
      return handleShareLinkEvents(request, path.split('/')[3], env);
    }
    
    // Preview serving is also before auth
    if (path.match(/^\/preview\/[\w-]+/)) {
      return handleServePreview(path, env);
    }

    // Templates are public — browsable without sign-in
    if (path === '/api/templates' && request.method === 'GET') {
      try { return await handleListTemplates(request, env); }
      catch (e: any) {
        console.error('templates_list_error', { error: e.message, stack: e.stack?.split('\n')[0] });
        void recordMetric(env.DB as any, 'templates_list_error', 1, { error: (e.message ?? '').slice(0, 100) });
        return json(request, env, { templates: [], error: 'Failed to load templates. Please try again.' }, 500);
      }
    }
    if (path.match(/^\/api\/templates\/[\w-]+$/) && request.method === 'GET') {
      try { return await handleGetTemplate(request, path.split('/')[3], env); }
      catch (e: any) {
        console.error('template_get_error', { slug: path.split('/')[3], error: e.message });
        return json(request, env, { error: 'Template not found' }, 404);
      }
    }

    let requestContext: RequestContext = { userId: 'unknown' };
    try {
      const auth = await requireAuth(request, env, path);
      if (!auth.ok) {
        return json(request, env, { error: auth.error || 'Unauthorized' }, auth.status || 401);
      }
      requestContext = { userId: auth.userId! };

      // ── Authenticated rate limiting ──────────────────────────────────
      // Now that we have a verified user ID, run a second per-user check
      // so that rate limits track the actual user, not just the IP.
      const userRl = rateLimiter.check(`user:${requestContext.userId}`);
      if (!userRl.allowed) {
        console.warn('rate_limit_exceeded_user', { userId: requestContext.userId, tier: rateLimitTier, retryAfterMs: userRl.retryAfterMs });
        const retryAfterSec = Math.ceil((userRl.retryAfterMs ?? 1000) / 1000);
        return withCors(
          request,
          env,
          new Response(
            JSON.stringify({ error: 'Too many requests', retryAfterSec }),
            {
              status: 429,
              headers: {
                'Content-Type': 'application/json',
                'Retry-After': String(retryAfterSec),
                'X-RateLimit-Remaining': '0',
              },
            },
          ),
        );
      }

      if (path === '/api/health') {
        return json(request, env, { status: 'ok', timestamp: new Date().toISOString(), version: '1.1.0' });
      }

        // ── Plan helpers ──────────────────────────────────────────────────────
        // Uses getBillingAccess() so internal bypass users get correct effective plan & limits.
        if (path === '/api/user/plan' && request.method === 'GET') {
          const billingAccess = await getBillingAccess(env.DB as any, requestContext.userId, env);

          const monthlyBuilds = await env.DB
            .prepare("SELECT COUNT(*) as n FROM tasks WHERE user_id = ? AND created_at >= date('now','start of month')")
            .bind(requestContext.userId)
            .first<{ n: number }>();

          console.log('plan_api_get', { userId: requestContext.userId, access: billingAccess.accessReason, bypass: billingAccess.hasInternalBypass });
          return json(request, env, {
            billingModel: 'per_build',
            hasPaidAccess: billingAccess.hasPaidAccess,
            hasInternalBypass: billingAccess.hasInternalBypass,
            accessReason: billingAccess.accessReason,
            buildsThisMonth: monthlyBuilds?.n ?? 0,
            upgradeCta: !billingAccess.hasPaidAccess
              ? 'Pay per build — describe what you want, see the price, and pay only when you approve.'
              : null,
          });
        }

        // ── User builds list ─────────────────────────────────────────────
        if (path === '/api/user/builds' && request.method === 'GET') {
          const rows = await env.DB.prepare(
            `SELECT t.id, t.title, t.status, t.created_at,
                    t.hosting_stripe_sub_id, t.hosting_active,
                    bp.amount_cents, bp.stripe_payment_intent_id,
                    bp.status as payment_status, bp.refunded_at
             FROM tasks t
             LEFT JOIN build_payments bp ON bp.task_id = t.id
             WHERE t.user_id = ?
             ORDER BY t.created_at DESC
             LIMIT 50`
          )
            .bind(requestContext.userId)
            .all();

          // Transform raw DB rows into the shape the frontend expects (UserBuild / HostedApp).
          // costCents defaults to 0 for builds that haven't been paid yet.
          const rawRows = (rows.results ?? []) as Array<Record<string, unknown>>;
          const builds = rawRows.map((r) => ({
            taskId: r.id as string,
            projectName: (r.title as string) || 'Untitled',
            date: r.created_at as string,
            costCents: (r.amount_cents as number) ?? 0,
            status: r.refunded_at
              ? 'refunded' as const
              : r.payment_status === 'succeeded'
                ? 'paid' as const
                : 'building' as const,
          }));

          const hostedApps = rawRows
            .filter((r) => r.hosting_active || r.hosting_stripe_sub_id)
            .map((r) => ({
              taskId: r.id as string,
              appName: (r.title as string) || 'Untitled',
              status: r.hosting_active ? 'active' as const : 'inactive' as const,
              monthlyCostCents: 2300, // $23/mo hosting per deployed app
            }));

          console.log('user_builds_list', { userId: requestContext.userId, buildCount: builds.length, hostedCount: hostedApps.length });
          return json(request, env, { builds, hostedApps });
        }

        // ── Cancel hosting for a deployed app ──────────────────────────────
        const cancelHostingMatch = path.match(/^\/api\/user\/builds\/([^/]+)\/cancel-hosting$/);
        if (cancelHostingMatch && request.method === 'POST') {
          const taskId = cancelHostingMatch[1];
          const task = await env.DB.prepare(
            'SELECT id, user_id, hosting_stripe_sub_id, hosting_active FROM tasks WHERE id = ? AND user_id = ?'
          ).bind(taskId, requestContext.userId).first() as Record<string, unknown> | null;

          if (!task) {
            return json(request, env, { error: 'not_found', message: 'Build not found.' }, 404);
          }
          if (!task.hosting_active) {
            return json(request, env, { success: true, message: 'Hosting already inactive.' });
          }

          // Cancel Stripe subscription if one exists
          if (task.hosting_stripe_sub_id) {
            try {
              const stripeService = createStripeService(env.STRIPE_SECRET_KEY ?? '');
              await stripeService.cancelSubscription(task.hosting_stripe_sub_id as string);
            } catch (err) {
              console.error('cancel_hosting_stripe_error', { taskId, error: err instanceof Error ? err.message : 'unknown' });
              // Continue — deactivate locally even if Stripe fails (webhook will also handle it)
            }
          }

          await env.DB.prepare(
            'UPDATE tasks SET hosting_active = 0 WHERE id = ?'
          ).bind(taskId).run();

          console.log('hosting_cancelled', { taskId, userId: requestContext.userId });
          return json(request, env, { success: true });
        }

        // ── Plan-gating: agent creation requires a paid build (bypassed for internal users) ─
        if (path.match(/^\/api\/tasks\/[^/]+\/automation-agents$/) && request.method === 'POST') {
          const access = await getBillingAccess(env.DB as any, requestContext.userId, env);
          if (!access.hasPaidAccess) {
            console.log('plan_gate_blocked', { route: 'create_agent', userId: requestContext.userId, reason: access.accessReason });
            return json(request, env, {
              error: 'payment_required',
              message: 'Complete a paid build to unlock automation agents.',
            }, 403);
          }
        }

        // ── Plan-gating: custom domain requires a paid build (bypassed for internal users) ─
        if (path.match(/^\/api\/tasks\/[^/]+\/custom-domain$/) && request.method === 'POST') {
          const access = await getBillingAccess(env.DB as any, requestContext.userId, env);
          if (!access.hasPaidAccess) {
            console.log('plan_gate_blocked', { route: 'custom_domain', userId: requestContext.userId, reason: access.accessReason });
            return json(request, env, {
              error: 'payment_required',
              message: 'Complete a paid build to unlock custom domains.',
            }, 403);
          }
        }

      if (path === '/api/tasks' && request.method === 'POST') {
        return handleCreateTask(request, env, ctx, requestContext);
      }
      if (path === '/api/tasks' && request.method === 'GET') {
        return handleListTasks(request, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+$/) && request.method === 'GET') {
        return handleGetTask(request, path.split('/').pop()!, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+$/) && request.method === 'DELETE') {
        return handleCancelTask(request, path.split('/').pop()!, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/stream$/)) {
        return handleTaskStream(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/collaboration\/.+/)) {
        const taskId = path.split('/')[3];
        const access = await resolveTaskAccess(env, taskId, requestContext.userId);
        if (!access) return json(request, env, { error: 'Task not found' }, 404);
        
        if (!env.COLLABORATION) return json(request, env, { error: 'Collaboration not available' }, 503);
        const doId = env.COLLABORATION.idFromName(taskId);
        const stub = env.COLLABORATION.get(doId);
        
        const url = new URL(request.url);
        url.pathname = url.pathname.replace(`/api/tasks/${taskId}/collaboration`, '');
        
        return stub.fetch(new Request(url.toString(), request));
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/diag$/) && request.method === 'GET') {
        const taskId = path.split('/')[3];
        const orchestrator = env.TASK_ORCHESTRATOR.get(env.TASK_ORCHESTRATOR.idFromName(taskId));
        const resp = await orchestrator.fetch(new Request('https://internal/diag', { headers: { 'x-task-id': taskId } }));
        return withCors(request, env, new Response(await resp.text(), { status: resp.status, headers: { 'Content-Type': 'application/json' } }));
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/comments$/) && request.method === 'GET') {
        return handleListTaskComments(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/comments$/) && request.method === 'POST') {
        return handleCreateTaskComment(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/intake$/) && request.method === 'POST') {
        return handleTaskIntake(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/approve-plan$/) && request.method === 'POST') {
        return handleApprovePlan(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/payment-intent$/) && request.method === 'POST') {
        return handleCreatePaymentIntent(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/replan$/) && request.method === 'POST') {
        return handleTaskReplan(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/rollback$/) && request.method === 'POST') {
        return handleTaskRollback(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/files$/) && request.method === 'GET') {
        return handleListTaskFiles(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/proposal-pdf$/) && request.method === 'GET') {
        return handleGetProposalPdf(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/files\/.+/) && request.method === 'GET') {
        const filePath = path.replace(/^\/api\/tasks\/[\w-]+\/files\//, '');
        return handleGetTaskFile(request, path.split('/')[3], filePath, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/deliverables$/) && request.method === 'GET') {
        return handleListTaskDeliverables(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/export-pdf$/) && request.method === 'POST') {
        const taskId = path.split('/')[3];
        return handleExportPdf(request, taskId, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/export-pptx$/) && request.method === 'POST') {
        const taskId = path.split('/')[3];
        return handleExportPptx(request, taskId, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/deck-action$/) && request.method === 'POST') {
        const taskId = path.split('/')[3];
        return handleDeckAction(request, taskId, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/brand-kit$/) && request.method === 'POST') {
        const taskId = path.split('/')[3];
        return handleBrandKitUpload(request, taskId, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/custom-domain$/) && request.method === 'POST') {
        const taskId = path.split('/')[3];
        return withCors(request, env, await routeSetCustomDomain(request, taskId, env, requestContext));
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/custom-domain$/) && request.method === 'GET') {
        const taskId = path.split('/')[3];
        return withCors(request, env, await routeGetCustomDomain(request, taskId, env, requestContext));
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/custom-domain$/) && request.method === 'DELETE') {
        const taskId = path.split('/')[3];
        return withCors(request, env, await routeDeleteCustomDomain(request, taskId, env, requestContext));
      }
      // User-facing DNS verification trigger — "Check DNS Now" button
      if (path.match(/^\/api\/tasks\/[\w-]+\/custom-domain\/verify$/) && request.method === 'POST') {
        const taskId = path.split('/')[3];
        const result = await verifySingleDomain(env.DB as D1Database, taskId);
        return withCors(request, env, new Response(JSON.stringify(result), {
          status: result.status === 'not_found' ? 404 : 200,
          headers: { 'Content-Type': 'application/json' },
        }));
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/health-checks$/) && request.method === 'GET') {
        const taskId = path.split('/')[3];
        const checks = await env.DB.prepare(
          'SELECT endpoint, status_code, latency_ms, error_reason, checked_at FROM health_checks WHERE task_id = ? ORDER BY checked_at DESC LIMIT 50'
        ).bind(taskId).all().catch(() =>
          // Fallback if error_reason column doesn't exist yet
          env.DB.prepare(
            'SELECT endpoint, status_code, latency_ms, checked_at FROM health_checks WHERE task_id = ? ORDER BY checked_at DESC LIMIT 50'
          ).bind(taskId).all()
        );
        const results = checks.results ?? [];
        const total = results.length;
        const healthy = results.filter((c: any) => c.status_code >= 200 && c.status_code < 400).length;
        const failed = results.filter((c: any) => c.status_code === 0).length;
        const serverErrors = results.filter((c: any) => c.status_code >= 500).length;
        const uptimePct = total > 0 ? Math.round((healthy / total) * 1000) / 10 : 100;
        const avgLatencyMs = total > 0 ? Math.round(results.reduce((sum: number, c: any) => sum + (c.latency_ms ?? 0), 0) / total) : 0;

        // Build failure reason breakdown
        const failureReasons: Record<string, number> = {};
        for (const c of results as any[]) {
          if (c.status_code === 0 && c.error_reason) {
            failureReasons[c.error_reason] = (failureReasons[c.error_reason] ?? 0) + 1;
          }
        }

        return json(request, env, {
          checks: results,
          uptimePct,
          avgLatencyMs,
          summary: { total, healthy, failed, serverErrors },
          failureReasons,
        });
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/analytics$/) && request.method === 'GET') {
        const taskId = path.split('/')[3];
        return handleGetTaskAnalytics(request, taskId, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/analytics\/pageviews$/) && request.method === 'GET') {
        const taskId = path.split('/')[3];
        return handleGetAnalyticsPageviews(request, taskId, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/analytics\/summary$/) && request.method === 'GET') {
        const taskId = path.split('/')[3];
        return handleGetAnalyticsSummary(request, taskId, env, requestContext);
      }
      // GET /api/tasks/:id/export — returns export manifest for agency delivery
      if (path.match(/^\/api\/tasks\/[\w-]+\/export$/) && request.method === 'GET') {
        const taskId = path.split('/')[3];
        const task = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
          .bind(taskId, requestContext.userId).first<{ id: string }>();
        if (!task) return json(request, env, { error: 'Not found' }, 404);

        const preview = await env.DB.prepare(
          'SELECT r2_prefix FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
        ).bind(taskId).first<{ r2_prefix: string }>();
        if (!preview) return json(request, env, { error: 'No build found' }, 404);

        const manifestObj = await env.WORKSPACES.get(`${preview.r2_prefix}/_manifest.json`);
        const manifest = manifestObj ? await manifestObj.json<Record<string, string>>() : {};
        const runtimeObj = await env.WORKSPACES.get(`${preview.r2_prefix}/_runtime.json`);
        const runtimeConfig = runtimeObj ? await runtimeObj.json<unknown>() : null;

        console.log(`task_export taskId=${taskId} prefix=${preview.r2_prefix} fileCount=${Object.keys(manifest).length}`);
        return json(request, env, { files: manifest, runtimeConfig, exportedAt: new Date().toISOString() });
      }

      // POST /api/tasks/:id/export-zip — returns a download URL for source files bundle
      // Iteration 1 returns a JSON bundle at a signed R2 key (real zip binary via fflate is Iteration 1b)
      // Assumption: previews table has r2_prefix pointing to the generated app files in WORKSPACES bucket
      if (path.match(/^\/api\/tasks\/[\w-]+\/export-zip$/) && request.method === 'POST') {
        const taskId = path.split('/')[3];
        const task = await env.DB.prepare('SELECT id, user_id FROM tasks WHERE id = ? AND user_id = ?')
          .bind(taskId, requestContext.userId).first<{ id: string; user_id: string }>();
        if (!task) return json(request, env, { error: 'Not found' }, 404);

        const preview = await env.DB.prepare(
          'SELECT r2_prefix FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
        ).bind(taskId).first<{ r2_prefix: string }>();
        if (!preview) return json(request, env, { error: 'No preview files found' }, 404);

        // Collect source files from R2
        const filenames = ['index.html', 'styles.css', 'app.js'];
        const files: Record<string, string> = {};
        for (const name of filenames) {
          const obj = await env.WORKSPACES.get(`${preview.r2_prefix}/${name}`);
          if (obj) files[name] = await obj.text();
        }

        // Store bundle as a new R2 object and return its key as download URL
        // Frontend will fetch via /api/files/:key — real binary zip is Iteration 1b
        const exportKey = `exports/${requestContext.userId}/${taskId}/export-${Date.now()}.json`;
        await env.WORKSPACES.put(exportKey, JSON.stringify(files), {
          httpMetadata: { contentType: 'application/json' },
        });

        console.log(`task_export_zip taskId=${taskId} prefix=${preview.r2_prefix} files=${Object.keys(files).length}`);
        return json(request, env, { downloadUrl: `/api/files/${exportKey}` });
      }

      // POST /api/tasks/:id/domain — Iteration 7: Custom Domain Automation (legacy endpoint)
      // Registers a custom hostname via Cloudflare Custom Hostnames API.
      // Prefer /api/tasks/:id/custom-domain (full CRUD with DNS verification).
      if (path.match(/^\/api\/tasks\/[\w-]+\/domain$/) && request.method === 'POST') {
        const taskId = path.split('/')[3];
        const { domain } = await readJsonBody<{ domain: string }>(request);

        if (!domain || !/^[a-z0-9][a-z0-9-._]+\.[a-z]{2,}$/i.test(domain)) {
          return json(request, env, { error: 'Invalid domain format' }, 400);
        }

        const { CustomDomainProvisioner } = await import('./orchestrator/steps/CustomDomainProvisioner');
        const provisioner = new CustomDomainProvisioner(
          { CF_ACCOUNT_ID: env.CF_ACCOUNT_ID, CF_API_TOKEN: env.CF_API_TOKEN, CF_ZONE_ID: env.CF_ZONE_ID },
          env.DB as any
        );
        const domainId = crypto.randomUUID();
        const result = await provisioner.registerHostname(domainId, domain, taskId);
        return json(request, env, { status: 'pending_dns', cnameTarget: 'preview.box.j--a.net', cfRegistered: result.registered });
      }

      if (path.match(/^\/api\/tasks\/[\w-]+\/errors$/) && request.method === 'GET') {
        const taskId = path.split('/')[3];
        return handleGetTaskErrors(request, taskId, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/auto-fix-history$/) && request.method === 'GET') {
        const taskId = path.split('/')[3];
        return handleGetAutoFixHistory(request, taskId, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/backend$/) && request.method === 'GET') {
        const taskId = path.split('/')[3];
        return handleGetTaskBackendFiles(request, taskId, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/redeploy$/) && request.method === 'POST') {
        const taskId = path.split('/')[3];
        const doId = env.TASK_ORCHESTRATOR.idFromName(taskId);
        const stub = env.TASK_ORCHESTRATOR.get(doId);
        await stub.fetch(new Request(`https://internal/redeploy`, { method: 'POST' }));
        return json(request, env, { ok: true, message: 'Redeploy triggered' });
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/debrief$/) && request.method === 'POST') {
        const taskId = path.split('/')[3];
        return handleMeetingDebrief(request, taskId, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/agents$/) && request.method === 'GET') {
        return handleListTaskAgents(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/objective$/) && request.method === 'GET') {
        return handleListTaskObjectiveIterations(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/collaborators$/) && request.method === 'GET') {
        return handleListTaskCollaborators(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/collaborators$/) && request.method === 'POST') {
        return handleAddTaskCollaborator(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/collaborators\/invites$/) && request.method === 'GET') {
        return handleListTaskCollaboratorInvites(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/collaborators\/invites$/) && request.method === 'POST') {
        return handleCreateTaskCollaboratorInvite(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/collaborators\/invites\/[^/]+\/accept$/) && request.method === 'POST') {
        return handleAcceptTaskCollaboratorInvite(request, path.split('/')[3], decodeURIComponent(path.split('/')[6]), env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/collaborators\/invites\/[^/]+\/revoke$/) && request.method === 'POST') {
        return handleRevokeTaskCollaboratorInvite(request, path.split('/')[3], decodeURIComponent(path.split('/')[6]), env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/collaborators\/[^/]+$/) && request.method === 'DELETE') {
        return handleRemoveTaskCollaborator(request, path.split('/')[3], decodeURIComponent(path.split('/')[5]), env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/graph$/) && request.method === 'GET') {
        return handleGetTaskGraph(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/graph\/decompose$/) && request.method === 'POST') {
        return handleDecomposeTaskGraph(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/capability-graph$/) && request.method === 'GET') {
        return handleGetCapabilityGraph(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/capability-graph\/compile$/) && request.method === 'POST') {
        return handleCompileCapabilityGraph(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/capability-graph\/[^/]+\/retry$/) && request.method === 'POST') {
        return handleRetryCapabilityNode(
          request,
          path.split('/')[3],
          decodeURIComponent(path.split('/')[5]),
          env,
          requestContext
        );
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/artifacts\/[^/]+\/evaluations$/) && request.method === 'GET') {
        return handleGetArtifactEvaluations(
          request,
          path.split('/')[3],
          decodeURIComponent(path.split('/')[5]),
          env,
          requestContext
        );
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/agents\/[^/]+\/runtime$/) && request.method === 'GET') {
        return handleGetAgentRuntime(
          request,
          path.split('/')[3],
          decodeURIComponent(path.split('/')[5]),
          env,
          requestContext
        );
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/agents\/[^/]+\/runtime\/policy$/) && request.method === 'POST') {
        return handleUpsertAgentRuntimePolicy(
          request,
          path.split('/')[3],
          decodeURIComponent(path.split('/')[5]),
          env,
          requestContext
        );
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/memory$/) && request.method === 'GET') {
        return handleListTaskAgentMemory(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/memory$/) && request.method === 'POST') {
        return handleUpsertTaskAgentMemory(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/messages$/) && request.method === 'GET') {
        return handleListTaskMessages(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/messages$/) && request.method === 'POST') {
        return handleCreateTaskMessage(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/coordinator$/) && request.method === 'GET') {
        return handleGetTaskCoordinator(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/costs$/) && request.method === 'GET') {
        return handleGetTaskCosts(request, path.split('/')[3], env, requestContext);
      }

      // M9.2 — Automation agent CRUD routes (background jobs stored in _runtime.json in R2)
      // These are distinct from capability task_agents (AI consultant agents). Path prefix:
      // /api/tasks/:id/automation-agents to avoid collision with existing /agents routes.

      if (path.match(/^\/api\/tasks\/[\w-]+\/automation-agents$/) && request.method === 'GET') {
        return handleListAutomationAgents(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/automation-agents\/preview$/) && request.method === 'POST') {
        return handlePreviewAutomationAgent(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/automation-agents$/) && request.method === 'POST') {
        return handleCreateAutomationAgent(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/automation-agents\/[^/]+$/) && request.method === 'PATCH') {
        return handleToggleAutomationAgent(request, path.split('/')[3], path.split('/')[5], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/automation-agents\/[^/]+$/) && request.method === 'DELETE') {
        return handleDeleteAutomationAgent(request, path.split('/')[3], path.split('/')[5], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/automation-agents\/[^/]+\/runs$/) && request.method === 'GET') {
        return handleGetAutomationAgentRuns(request, path.split('/')[3], path.split('/')[5], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/automation-agents\/[^/]+\/run$/) && request.method === 'POST') {
        return handleRunAutomationAgent(request, path.split('/')[3], path.split('/')[5], env, requestContext);
      }
      // M9.3 — Per-agent billing routes
      if (path.match(/^\/api\/tasks\/[\w-]+\/automation-agents\/[^/]+\/activate$/) && request.method === 'POST') {
        return handleActivateAutomationAgent(request, path.split('/')[3], path.split('/')[5], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/automation-agents\/[^/]+\/subscription$/) && request.method === 'GET') {
        return handleGetAutomationAgentSubscription(request, path.split('/')[3], path.split('/')[5], env, requestContext);
      }

      // POST /api/tasks/:id/publish — marks the app as published and returns its preview URL
      // Assumption: "published" means the app is ready to share publicly. We reuse the existing
      // preview_url from the previews table as the permanent share link (the preview IS the live URL).
      if (path.match(/^\/api\/tasks\/[\w-]+\/publish$/) && request.method === 'POST') {
        const taskId = path.split('/')[3];

        const task = await env.DB.prepare(
          'SELECT id, status FROM tasks WHERE id = ? AND user_id = ?'
        ).bind(taskId, requestContext.userId).first<{ id: string; status: string }>();
        if (!task) return json(request, env, { error: 'Not found' }, 404);

        const now = new Date().toISOString();
        await env.DB.prepare(
          'UPDATE tasks SET status = ?, published_at = ? WHERE id = ?'
        ).bind('published', now, taskId).run();

        const preview = await env.DB.prepare(
          'SELECT preview_url FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
        ).bind(taskId).first<{ preview_url: string }>();

        const publishedUrl = preview?.preview_url ?? null;
        console.log(`task_published taskId=${taskId} url=${publishedUrl}`);
        return json(request, env, { success: true, publishedUrl });
      }

      if (path === '/api/human-tasks' && request.method === 'GET') {
        return handleListHumanTasks(request, env, requestContext);
      }
      if (path.match(/^\/api\/human-tasks\/[\w-]+$/) && request.method === 'PATCH') {
        return handleUpdateHumanTask(request, path.split('/').pop()!, env, requestContext);
      }

      if (path === '/api/templates' && request.method === 'GET') {
        return handleListTemplates(request, env);
      }
      if (path.match(/^\/api\/templates\/[\w-]+$/) && request.method === 'GET') {
        return handleGetTemplate(request, path.split('/')[3], env);
      }

      if (path === '/api/files/upload' && request.method === 'POST') {
        return handleFileUpload(request, env, requestContext);
      }
      if (path.match(/^\/api\/files\/[\w-]+$/) && request.method === 'GET') {
        return handleGetFile(request, path.split('/').pop()!, env, requestContext);
      }
      if (path === '/api/workspace/files' && request.method === 'GET') {
        return handleListWorkspaceFiles(request, env, requestContext);
      }

      if (path === '/api/previews' && request.method === 'GET') {
        return handleListPreviews(request, env, requestContext);
      }
      if (path.match(/^\/api\/previews\/[\w-]+$/) && request.method === 'GET') {
        return handleGetPreview(request, path.split('/').pop()!, env, requestContext);
      }
      if (path.match(/^\/api\/previews\/[\w-]+$/) && request.method === 'DELETE') {
        return handleDeletePreview(request, path.split('/').pop()!, env, requestContext);
      }
      if (path.match(/^\/api\/previews\/[\w-]+$/) && request.method === 'PATCH') {
        return handleUpdatePreview(request, path.split('/').pop()!, request, env, requestContext);
      }
      if (path === '/api/secrets/status' && request.method === 'GET') {
        return handleGetSecretStatus(request, env, requestContext);
      }
      if (path === '/api/secrets/audit' && request.method === 'GET') {
        return handleGetSecretAuditEvents(request, env, requestContext);
      }
      if (path === '/api/secrets' && request.method === 'POST') {
        return handleUpsertSecret(request, env, requestContext);
      }
      if (path.match(/^\/api\/secrets\/[\w-]+$/) && request.method === 'DELETE') {
        return handleDeleteSecret(request, path.split('/').pop()!, env, requestContext);
      }
      if (path.match(/^\/api\/sandboxes\/[^/]+\/status$/) && request.method === 'GET') {
        return handleSandboxStatus(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/sandboxes\/[^/]+\/reconcile$/) && request.method === 'POST') {
        return handleSandboxReconcile(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/sandboxes\/[\w-]+\/teardown$/) && request.method === 'POST') {
        return handleSandboxTeardown(request, path.split('/')[3], env, requestContext);
      }
      if (path === '/api/ops/synthetic-failure' && request.method === 'POST') {
        return handleSyntheticFailure(request, env, requestContext);
      }
      if (path === '/api/analytics/events' && request.method === 'POST') {
        return handleAnalyticsEvents(request, env, requestContext);
      }
      if (path === '/api/analytics/funnel' && request.method === 'GET') {
        return handleAnalyticsFunnel(request, env, requestContext);
      }
      if (path === '/api/analytics/retention' && request.method === 'GET') {
        return handleAnalyticsRetention(request, env, requestContext);
      }
      if (path === '/api/analytics/errors' && request.method === 'GET') {
        return handleAnalyticsErrors(request, env, requestContext);
      }

      if (path === '/api/share-links' && request.method === 'POST') {
        return handleCreateShareLink(request, env, requestContext);
      }
      if (path.match(/^\/api\/share-links\/[\w]+\/analytics$/) && request.method === 'GET') {
        return handleShareLinkAnalytics(request, path.split('/')[3], env, requestContext);
      }

      // Image generation via Gemini
      if (path === '/api/image/generate' && request.method === 'POST') {
        return handleImageGenerate(request, env, requestContext);
      }

      // Video generation via Google Veo
      if (path === '/api/video/generate' && request.method === 'POST') {
        return handleVideoGenerate(request, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/generate-video$/) && request.method === 'POST') {
        const taskId = path.split('/')[3];
        return handleVideoGenerate(request, env, requestContext, taskId);
      }

      // -----------------------------------------------------------------------
      // M2.1 — Email notification preferences (Wave 2B)
      // -----------------------------------------------------------------------
      if (path === '/api/email/preferences' && request.method === 'GET') {
        const prefs = await getUserPreferences(env.DB as any, requestContext.userId);
        console.log('email_preferences_get', { userId: requestContext.userId });
        return json(request, env, prefs);
      }
      if (path === '/api/email/preferences' && request.method === 'PATCH') {
        const body = await readJsonBody<Partial<{ build_complete: boolean; build_failed: boolean; daily_summary: boolean }>>(request);
        await updatePreferences(env.DB as any, requestContext.userId, body);
        const updated = await getUserPreferences(env.DB as any, requestContext.userId);
        console.log('email_preferences_updated', { userId: requestContext.userId });
        return json(request, env, updated);
      }

      // -----------------------------------------------------------------------
      // Onboarding completion tracking
      // -----------------------------------------------------------------------
      if (path === '/api/onboarding/status' && request.method === 'GET') {
        const status = await getOnboardingStatus(env.DB as any, requestContext.userId);
        console.log('onboarding_status_get', { userId: requestContext.userId, completed: status.completed });
        return json(request, env, status);
      }
      if (path === '/api/onboarding/complete' && request.method === 'POST') {
        const body = await readJsonBody<{ intent?: string; templateId?: string | null; projectName?: string }>(request);
        if (!body.intent || !body.projectName) {
          return json(request, env, { error: 'intent and projectName are required' }, 400);
        }
        try {
          const result = await completeOnboarding(env.DB as any, requestContext.userId, {
            intent: body.intent,
            templateId: body.templateId ?? null,
            projectName: body.projectName,
          });
          console.log('onboarding_completed', { userId: requestContext.userId, intent: body.intent });
          return json(request, env, result);
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : 'Failed to record onboarding';
          return json(request, env, { error: message }, 400);
        }
      }

      // -----------------------------------------------------------------------
      // M2.2 / M7 — Job queue admin routes (Wave 2B, admin-gated in M7)
      // All /api/admin/* routes require ADMIN_USER_IDS membership.
      // Falls back to legacy ADMIN_USER_ID single-user check if ADMIN_USER_IDS unset.
      // -----------------------------------------------------------------------
      if (path === '/api/admin/jobs' && request.method === 'GET') {
        const adminOk = env.ADMIN_USER_IDS
          ? isAdmin(env, requestContext.userId)
          : !env.ADMIN_USER_ID || requestContext.userId === env.ADMIN_USER_ID;
        if (!adminOk) {
          console.log('admin_jobs_forbidden', { userId: requestContext.userId });
          return json(request, env, { error: 'Forbidden', code: 'admin_required' }, 403);
        }
        const limit = parseInt(url.searchParams.get('limit') ?? '50', 10);
        const jobs = await listJobs(env.DB as any, { limit });
        console.log('admin_jobs_list', { userId: requestContext.userId, limit, count: jobs.length });
        return json(request, env, { jobs });
      }
      if (path === '/api/admin/jobs/stats' && request.method === 'GET') {
        const adminOk = env.ADMIN_USER_IDS
          ? isAdmin(env, requestContext.userId)
          : !env.ADMIN_USER_ID || requestContext.userId === env.ADMIN_USER_ID;
        if (!adminOk) {
          console.log('admin_jobs_stats_forbidden', { userId: requestContext.userId });
          return json(request, env, { error: 'Forbidden', code: 'admin_required' }, 403);
        }
        const stats = await getJobStats(env.DB as any);
        console.log('admin_jobs_stats', { userId: requestContext.userId, stats });
        return json(request, env, stats);
      }

      // -----------------------------------------------------------------------
      // M7 — Admin dashboard data routes
      // All require ADMIN_USER_IDS membership (or legacy ADMIN_USER_ID).
      // -----------------------------------------------------------------------

      // GET /api/admin/stats — platform aggregate metrics
      if (path === '/api/admin/stats' && request.method === 'GET') {
        const adminOk = env.ADMIN_USER_IDS
          ? isAdmin(env, requestContext.userId)
          : !env.ADMIN_USER_ID || requestContext.userId === env.ADMIN_USER_ID;
        if (!adminOk) {
          console.log('admin_stats_forbidden', { userId: requestContext.userId });
          return json(request, env, { error: 'Forbidden', code: 'admin_required' }, 403);
        }
        const stats = await getAdminStats(env.DB as any);
        console.log('admin_stats_get', { userId: requestContext.userId, stats });
        return json(request, env, stats);
      }

      // GET /api/admin/users?limit=20&offset=0 — paginated user list
      if (path === '/api/admin/users' && request.method === 'GET') {
        const adminOk = env.ADMIN_USER_IDS
          ? isAdmin(env, requestContext.userId)
          : !env.ADMIN_USER_ID || requestContext.userId === env.ADMIN_USER_ID;
        if (!adminOk) {
          console.log('admin_users_forbidden', { userId: requestContext.userId });
          return json(request, env, { error: 'Forbidden', code: 'admin_required' }, 403);
        }
        const limit = Math.min(parseInt(url.searchParams.get('limit') ?? '20', 10), 100);
        const offset = parseInt(url.searchParams.get('offset') ?? '0', 10);
        const result = await listAdminUsers(env.DB as any, { limit, offset });
        console.log('admin_users_list', { userId: requestContext.userId, limit, offset, total: result.total });
        return json(request, env, result);
      }

      // GET /api/admin/tasks?limit=20&offset=0&status=<optional> — paginated task list
      if (path === '/api/admin/tasks' && request.method === 'GET') {
        const adminOk = env.ADMIN_USER_IDS
          ? isAdmin(env, requestContext.userId)
          : !env.ADMIN_USER_ID || requestContext.userId === env.ADMIN_USER_ID;
        if (!adminOk) {
          console.log('admin_tasks_forbidden', { userId: requestContext.userId });
          return json(request, env, { error: 'Forbidden', code: 'admin_required' }, 403);
        }
        const limit = Math.min(parseInt(url.searchParams.get('limit') ?? '20', 10), 100);
        const offset = parseInt(url.searchParams.get('offset') ?? '0', 10);
        const status = url.searchParams.get('status') ?? undefined;
        const result = await listAdminTasks(env.DB as any, { limit, offset, status });
        console.log('admin_tasks_list', { userId: requestContext.userId, limit, offset, status, total: result.total });
        return json(request, env, result);
      }

      // -----------------------------------------------------------------------
      // M9 — Structured metrics (migration 040, platform_metrics table)
      // Aggregated event counts and time-series for admin observability.
      // -----------------------------------------------------------------------

      // GET /api/admin/metrics — aggregated event counts
      if (path === '/api/admin/metrics' && request.method === 'GET') {
        const adminOk = env.ADMIN_USER_IDS
          ? isAdmin(env, requestContext.userId)
          : !env.ADMIN_USER_ID || requestContext.userId === env.ADMIN_USER_ID;
        if (!adminOk) {
          console.log('admin_metrics_forbidden', { userId: requestContext.userId });
          return json(request, env, { error: 'Forbidden', code: 'admin_required' }, 403);
        }
        const since = url.searchParams.get('since') || undefined;
        const eventFilter = url.searchParams.get('event') || undefined;
        try {
          const metrics = await queryMetrics(env.DB as any, { since, eventFilter });
          console.log('admin_metrics_query', { userId: requestContext.userId, since, eventFilter, resultCount: metrics.length });
          return json(request, env, { metrics });
        } catch (err) {
          // Graceful fallback if platform_metrics table doesn't exist yet
          console.warn('admin_metrics_query_failed', { error: err instanceof Error ? err.message : String(err) });
          return json(request, env, { metrics: [] });
        }
      }

      // GET /api/admin/metrics/timeseries?event=<name>&days=30 — daily buckets
      if (path === '/api/admin/metrics/timeseries' && request.method === 'GET') {
        const adminOk = env.ADMIN_USER_IDS
          ? isAdmin(env, requestContext.userId)
          : !env.ADMIN_USER_ID || requestContext.userId === env.ADMIN_USER_ID;
        if (!adminOk) {
          console.log('admin_metrics_timeseries_forbidden', { userId: requestContext.userId });
          return json(request, env, { error: 'Forbidden', code: 'admin_required' }, 403);
        }
        const event = url.searchParams.get('event');
        if (!event) {
          return json(request, env, { error: 'event query parameter is required' }, 400);
        }
        const days = parseInt(url.searchParams.get('days') || '30', 10);
        try {
          const series = await queryMetricTimeSeries(env.DB as any, event, days);
          console.log('admin_metrics_timeseries', { userId: requestContext.userId, event, days, buckets: series.length });
          return json(request, env, { event, series });
        } catch (err) {
          console.warn('admin_metrics_timeseries_failed', { error: err instanceof Error ? err.message : String(err) });
          return json(request, env, { event, series: [] });
        }
      }

      // -----------------------------------------------------------------------
      // Admin — Batch DNS verification for all pending custom domains
      // POST /api/admin/verify-domains — triggers verification for all pending domains
      // -----------------------------------------------------------------------
      if (path === '/api/admin/verify-domains' && request.method === 'POST') {
        const adminOk = env.ADMIN_USER_IDS
          ? isAdmin(env, requestContext.userId)
          : !env.ADMIN_USER_ID || requestContext.userId === env.ADMIN_USER_ID;
        if (!adminOk) {
          console.log('admin_verify_domains_forbidden', { userId: requestContext.userId });
          return json(request, env, { error: 'Forbidden', code: 'admin_required' }, 403);
        }
        const results = await verifyPendingDomains(env.DB as D1Database);
        console.log('admin_verify_domains', { userId: requestContext.userId, ...results });
        return json(request, env, results);
      }

      // -----------------------------------------------------------------------
      // Smoke test — POST /api/admin/smoke-test
      // Runs all health checks against the current deployment and returns a
      // SmokeTestReport JSON payload. Admin-only.
      // -----------------------------------------------------------------------
      if (path === '/api/admin/smoke-test' && request.method === 'POST') {
        const adminOk = env.ADMIN_USER_IDS
          ? isAdmin(env, requestContext.userId)
          : !env.ADMIN_USER_ID || requestContext.userId === env.ADMIN_USER_ID;
        if (!adminOk) {
          console.log('admin_smoke_test_forbidden', { userId: requestContext.userId });
          return json(request, env, { error: 'Forbidden', code: 'admin_required' }, 403);
        }
        const baseUrl = API_BASE_FROM_REQUEST(request);
        const report = await runSmokeTests({ baseUrl });
        console.log('smoke_test_complete', { userId: requestContext.userId, pass: report.passCount, fail: report.failCount, skip: report.skipCount });
        return json(request, env, report);
      }

      // -----------------------------------------------------------------------
      // M2.3 — Generic file upload endpoint (Wave 2B)
      // Uploads a single file to R2 at uploads/{userId}/{uuid}/{filename}.
      // Returns { url, name, type, size } — url is publicly readable via preview worker.
      // Assumption: max file size 50 MB. Single-file per request.
      // -----------------------------------------------------------------------
      if (path === '/api/upload' && request.method === 'POST') {
        const formData = await request.formData();
        const file = formData.get('file') as File | null;
        if (!file || typeof file === 'string') {
          return json(request, env, { error: 'No file provided. Send multipart/form-data with a "file" field.' }, 400);
        }
        const MAX_SIZE = 50 * 1024 * 1024; // 50 MB
        if (file.size > MAX_SIZE) {
          return json(request, env, { error: 'File exceeds the 50 MB limit.' }, 413);
        }
        const uuid = crypto.randomUUID();
        const key = `uploads/${requestContext.userId}/${uuid}/${file.name}`;
        await env.WORKSPACES.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
        const url = `https://preview.agentbox.io/${key}`;
        console.log('file_upload_success', { userId: requestContext.userId, key, size: file.size });
        return json(request, env, { url, name: file.name, type: file.type, size: file.size }, 201);
      }

      // -----------------------------------------------------------------------
      // M3 — Billing / subscription routes
      // -----------------------------------------------------------------------

      // GET /api/billing/access — unified billing access check (subscription + internal bypass)
      if (path === '/api/billing/access' && request.method === 'GET') {
        const access = await getBillingAccess(env.DB as any, requestContext.userId, env);
        console.log('billing_access_check', { userId: requestContext.userId, ...access });
        return json(request, env, { access });
      }

      if (path === '/api/billing/subscription' && request.method === 'GET') {
        // Per-build model: return billing access info instead of subscription details
        const billingAccess = await getBillingAccess(env.DB as any, requestContext.userId, env);
        console.log('billing_subscription_get', { userId: requestContext.userId, plan: billingAccess.effectivePlan, bypass: billingAccess.hasInternalBypass });
        return json(request, env, {
          subscription: {
            plan: billingAccess.effectivePlan,
            status: billingAccess.hasPaidAccess ? 'active' : 'none',
            hasInternalBypass: billingAccess.hasInternalBypass,
            billingModel: 'per_build',
          },
        });
      }

      if (path === '/api/billing/portal' && request.method === 'POST') {
        try {
          const result = await createBillingPortalSession(env, env.DB as any, requestContext.userId);
          console.log('billing_portal_initiated', { userId: requestContext.userId });
          return json(request, env, result);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Portal session failed';
          console.error('billing_portal_error', { userId: requestContext.userId, error: msg });
          return json(request, env, { error: msg }, 400);
        }
      }

      // POST /api/billing/addon-checkout — Stripe Checkout Session for a single add-on purchase
      // Assumption: STRIPE_PRICE_CUSTOM_DOMAIN / _REAL_DATABASE / _PAYMENTS env vars are set.
      // After payment: Stripe webhook fires checkout.session.completed → apply add-on to project.
      if (path === '/api/billing/addon-checkout' && request.method === 'POST') {
        const body = await readJsonBody<{ taskId: string; addonId: string }>(request);
        const { taskId, addonId } = body;

        const ADDON_PRICE_IDS: Record<string, string | undefined> = {
          'custom-domain': env.STRIPE_PRICE_CUSTOM_DOMAIN,
          'real-database': env.STRIPE_PRICE_REAL_DATABASE,
          'payments': env.STRIPE_PRICE_PAYMENTS,
        };

        const priceId = ADDON_PRICE_IDS[addonId];
        if (!priceId) {
          return json(request, env, { error: `Unknown or unconfigured add-on: ${addonId}` }, 400);
        }

        try {
          const stripeService = createStripeService(env.STRIPE_SECRET_KEY ?? '');
          const session = await stripeService.createAddonCheckoutSession({
            priceId,
            successUrl: `${env.APP_URL ?? 'https://box.j--a.net'}/?addon_success=${addonId}&task=${taskId}`,
            cancelUrl: `${env.APP_URL ?? 'https://box.j--a.net'}/`,
            metadata: { userId: requestContext.userId, taskId, addonId },
          });
          console.log('addon_checkout_initiated', { userId: requestContext.userId, addonId, taskId });
          return json(request, env, { checkoutUrl: session.url });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Addon checkout failed';
          console.error('addon_checkout_error', { userId: requestContext.userId, addonId, error: msg });
          return json(request, env, { error: msg }, 500);
        }
      }

      // -----------------------------------------------------------------------
      // M4 — Growth experiments (Wave 3B)
      // -----------------------------------------------------------------------

      // GET /api/growth/:taskId/experiments
      if (path.match(/^\/api\/growth\/[\w-]+\/experiments$/) && request.method === 'GET') {
        const taskId = path.split('/')[3];
        const access = await resolveTaskAccess(env, taskId, requestContext.userId);
        if (!access) return json(request, env, { error: 'Task not found' }, 404);
        const experiments = await listExperiments(env.DB as any, taskId);
        console.log('growth_experiments_list', { userId: requestContext.userId, taskId, count: experiments.length });
        return json(request, env, { experiments });
      }

      // PATCH /api/growth/:taskId/experiments/:experimentId
      if (path.match(/^\/api\/growth\/[\w-]+\/experiments\/[\w-]+$/) && request.method === 'PATCH') {
        const parts = path.split('/');
        const taskId = parts[3];
        const experimentId = parts[5];
        const access = await resolveTaskAccess(env, taskId, requestContext.userId);
        if (!access) return json(request, env, { error: 'Task not found' }, 404);
        const body = await readJsonBody<{ status: string }>(request);
        const validStatuses = ['backlog', 'running', 'complete'];
        if (!body.status || !validStatuses.includes(body.status)) {
          return json(request, env, { error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` }, 400);
        }
        try {
          const experiment = await updateExperimentStatus(env.DB as any, taskId, experimentId, body.status);
          console.log('growth_experiment_status_updated', { userId: requestContext.userId, taskId, experimentId, status: body.status });
          return json(request, env, { experiment });
        } catch (err: any) {
          console.error('growth_experiment_update_error', { userId: requestContext.userId, taskId, experimentId, error: err?.message });
          return json(request, env, { error: 'Experiment not found or update failed' }, 404);
        }
      }

      // GET /api/growth/:taskId/experiments/:experimentId/ad-kit
      if (path.match(/^\/api\/growth\/[\w-]+\/experiments\/[\w-]+\/ad-kit$/) && request.method === 'GET') {
        const parts = path.split('/');
        const taskId = parts[3];
        const experimentId = parts[5];
        const access = await resolveTaskAccess(env, taskId, requestContext.userId);
        if (!access) return json(request, env, { error: 'Task not found' }, 404);
        try {
          const result = await getExperimentAdKit(env.DB as any, taskId, experimentId);
          console.log('growth_experiment_adkit_get', { userId: requestContext.userId, taskId, experimentId });
          return json(request, env, result);
        } catch (err: any) {
          console.error('growth_experiment_adkit_error', { userId: requestContext.userId, taskId, experimentId, error: err?.message });
          return json(request, env, { error: 'Experiment or ad kit not found' }, 404);
        }
      }

      // -----------------------------------------------------------------------
      // M5 — Operate runbook (Wave 3B)
      // -----------------------------------------------------------------------

      // GET /api/operate/:taskId/runbook
      if (path.match(/^\/api\/operate\/[\w-]+\/runbook$/) && request.method === 'GET') {
        const taskId = path.split('/')[3];
        const access = await resolveTaskAccess(env, taskId, requestContext.userId);
        if (!access) return json(request, env, { error: 'Task not found' }, 404);
        const runbook = await getRunbook(env.DB as any, taskId);
        console.log('operate_runbook_get', { userId: requestContext.userId, taskId, found: runbook !== null });
        return json(request, env, { runbook: runbook ?? null });
      }

      // POST /api/operate/:taskId/runbook/generate
      if (path.match(/^\/api\/operate\/[\w-]+\/runbook\/generate$/) && request.method === 'POST') {
        const taskId = path.split('/')[3];
        const access = await resolveTaskAccess(env, taskId, requestContext.userId);
        if (!access) return json(request, env, { error: 'Task not found' }, 404);
        try {
          // Send generate_runbook action to the TaskOrchestrator Durable Object
          const orchestratorId = env.TASK_ORCHESTRATOR.idFromName(taskId);
          const orchestrator = env.TASK_ORCHESTRATOR.get(orchestratorId);
          ctx.waitUntil(
            orchestrator.fetch(
              new Request('https://internal/intake', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-task-id': taskId },
                body: JSON.stringify({ type: 'generate_runbook' }),
              })
            ).catch((err: unknown) => {
              console.error('runbook_generation_do_error', {
                taskId,
                error: err instanceof Error ? err.message : String(err),
              });
            })
          );
          void recordMetric(env.DB as any, 'runbook_generation_triggered', 1, { task_id: taskId });
          console.log('operate_runbook_generation_queued', { userId: requestContext.userId, taskId });
          return json(request, env, { queued: true });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to queue runbook generation';
          return json(request, env, { error: message }, 500);
        }
      }

      // -----------------------------------------------------------------------
      // M6.1 — Marketplace (Wave 4B)
      // -----------------------------------------------------------------------

      // GET /api/marketplace/listings  ?category=&q=&limit=&offset=
      if (path === '/api/marketplace/listings' && request.method === 'GET') {
        const category = url.searchParams.get('category') ?? undefined;
        const q = url.searchParams.get('q') ?? undefined;
        const limit = parseInt(url.searchParams.get('limit') ?? '', 10) || 20;
        const offset = parseInt(url.searchParams.get('offset') ?? '', 10) || 0;
        const result = await listListings(env.DB as any, { category, q, limit, offset });
        console.log('marketplace_listings_list', { userId: requestContext.userId, category, q, limit, offset, total: result.total });
        return json(request, env, result);
      }

      // GET /api/marketplace/installed
      if (path === '/api/marketplace/installed' && request.method === 'GET') {
        const listings = await getUserInstalls(env.DB as any, requestContext.userId);
        console.log('marketplace_installed_list', { userId: requestContext.userId, count: listings.length });
        return json(request, env, { listings });
      }

      // GET /api/marketplace/listings/:slug
      if (path.match(/^\/api\/marketplace\/listings\/[^/]+$/) && request.method === 'GET') {
        const slug = path.split('/')[4];
        const listing = await getListing(env.DB as any, slug);
        if (!listing) {
          return json(request, env, { error: 'Listing not found' }, 404);
        }
        console.log('marketplace_listing_get', { userId: requestContext.userId, slug, id: listing.id });
        return json(request, env, { listing });
      }

      // POST /api/marketplace/listings/:id/install
      if (path.match(/^\/api\/marketplace\/listings\/[^/]+\/install$/) && request.method === 'POST') {
        const listingId = path.split('/')[4];
        const result = await installListing(env.DB as any, listingId, requestContext.userId);
        console.log('marketplace_listing_install', { userId: requestContext.userId, listingId, alreadyInstalled: result.alreadyInstalled });
        return json(request, env, { installed: true, alreadyInstalled: result.alreadyInstalled });
      }

      // -----------------------------------------------------------------------
      // Platform admin — /api/admin/* catch-all (legacy handleAdmin router)
      // M7: Now enforces ADMIN_USER_IDS check for all remaining /api/admin/* paths.
      // -----------------------------------------------------------------------
      if (path.startsWith('/api/admin')) {
        const adminOk = env.ADMIN_USER_IDS
          ? isAdmin(env, requestContext.userId)
          : !env.ADMIN_USER_ID || requestContext.userId === env.ADMIN_USER_ID;
        if (!adminOk) {
          console.log('admin_request_forbidden', { userId: requestContext.userId, path });
          return json(request, env, { error: 'Forbidden', code: 'admin_required' }, 403);
        }
        console.log('admin_request', { userId: requestContext.userId, path });
        return withCors(request, env, await handleAdmin(request, env, path));
      }

      const stage2Response = await handleStage2Route(request, env, requestContext);
      if (stage2Response) {
        return withCors(request, env, stage2Response);
      }

      // Request completed — no matching route found
      console.log('request_completed', { path, method: request.method, durationMs: Date.now() - startTime, status: 404 });
      return json(request, env, { error: 'Not found' }, 404);
    } catch (error) {
      console.error('fatal_request_error_outer_catch', {
        method: request.method,
        url: request.url,
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack?.split('\n').slice(0, 5).join(' | ') : undefined,
        elapsed: Date.now() - startTime,
      });

      const headers = new Headers({ 'Content-Type': 'application/json' });
      const origin = request.headers.get('Origin');
      const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
      const resolvedOrigin = resolveAllowedOrigin(origin, allowedOrigins) || '*';
      headers.set('Access-Control-Allow-Origin', resolvedOrigin);
      headers.set('Vary', 'Origin');
      headers.set('Access-Control-Allow-Methods', CORS_METHODS);
      headers.set('Access-Control-Allow-Headers', CORS_HEADERS);

      return new Response(
        JSON.stringify({ error: 'Internal server error', message: 'Fatal request failure' }),
        { status: 500, headers }
      );
    }
  },
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    if (event.cron === '0 9 * * 1') {
      // Weekly digest — runs every Monday at 09:00 UTC
      const { sendWeeklyDigests } = await import('./health-check-worker');
      ctx.waitUntil(sendWeeklyDigests(env as any));
    } else {
      // Every-5-minute tick:
      //   1. Run background job queue (M5 — Wave 2B)
      //   2. Run health checks
      // Two sequential calls per tick to keep the cron surface minimal.
      // Performance note: processNextBatch claims up to 10 jobs per run,
      // completing in well under the 30 s CPU limit.
      ctx.waitUntil(
        processNextBatch(env.DB as any, env as any).then(({ processed, failed }) => {
          console.log('cron_job_batch_complete', { processed, failed });
        }).catch((err: unknown) => {
          console.error('cron_job_batch_error', { message: err instanceof Error ? err.message : String(err) });
        })
      );
      // Auto-verify pending custom domain DNS records on every cron tick
      ctx.waitUntil(
        verifyPendingDomains(env.DB as any).then((results) => {
          const total = results.verified.length + results.failed.length + results.pending.length;
          if (total > 0) {
            console.log('cron_domain_verification', results);
            for (const d of results.verified) {
              void recordMetric(env.DB as any, 'domain_verified', 1, { domain: d });
            }
            for (const d of results.failed) {
              void recordMetric(env.DB as any, 'domain_verification_failed', 1, { domain: d });
            }
          }
        }).catch((err: unknown) => {
          // Graceful: don't break cron if custom_domains table doesn't exist
          const msg = err instanceof Error ? err.message : String(err);
          if (!msg.includes('no such table')) {
            console.error('cron_domain_verification_error', { message: msg });
          }
        })
      );
      // Clean up stale collaboration sessions (idle > 30 minutes)
      ctx.waitUntil(
        env.DB.prepare(
          `UPDATE collab_sessions SET status = 'disconnected'
           WHERE status = 'active' AND last_seen_at < datetime('now', '-30 minutes')`
        ).run().then((result: any) => {
          const cleaned = result?.meta?.changes ?? 0;
          if (cleaned > 0) {
            console.log('cron_collab_cleanup', { cleaned });
            void recordMetric(env.DB as any, 'collab_sessions_cleaned', cleaned);
          }
        }).catch((err: unknown) => {
          // collab_sessions table may not exist yet — that's fine
          const msg = err instanceof Error ? err.message : String(err);
          if (!msg.includes('no such table')) {
            console.error('cron_collab_cleanup_error', { message: msg });
          }
        })
      );
      const { default: healthCheck } = await import('./health-check-worker');
      return healthCheck.scheduled(event, env as any, ctx);
    }
  },
};

async function handleCreateTask(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  requestContext: RequestContext
): Promise<Response> {
  console.log('handleCreateTask_entry', { userId: requestContext.userId });
  const body = await readJsonBody<{
    instruction?: string;
    title?: string;
    templateSlug?: string;
    goalType?: GoalType;
    inputs?: Record<string, unknown>;
    checkpointMode?: CheckpointMode;
    requirements?: {
      providerKeysRequired?: string[];
      deployTarget?: 'cloudflare_managed';
      objective?: {
        metric?: string;
        targetValue?: number;
        unit?: string;
        deadlineDays?: number;
        successCriteria?: string;
      };
      agentSquad?: { enabled?: boolean; desiredAgents?: number };
      autonomousIteration?: { enabled?: boolean; maxCycles?: number };
    };
  }>(request);

  console.log('handleCreateTask_body_parsed', {
    hasInstruction: !!body.instruction,
    instructionLen: body.instruction?.length,
    goalType: body.goalType,
    hasTitle: !!body.title,
  });
  if (!body.instruction || body.instruction.trim().length < 10) {
    return json(request, env, { error: 'Instruction must be at least 10 characters' }, 400);
  }
  if (body.instruction.length > 50000) {
    const errorMsg = `Instruction must be 50000 characters or fewer (you sent ${body.instruction.length}).`;
    console.error('handleCreateTask_validation_error', {
      userId: requestContext.userId,
      error: errorMsg,
    });
    return json(request, env, { error: errorMsg }, 400);
  }

  const title = (body.title || body.instruction.slice(0, 80)).trim();
  if (!title || title.length > 120) {
    return json(request, env, { error: 'Title must be 1-120 characters' }, 400);
  }

  const goalType = GOAL_TYPES.includes(body.goalType as GoalType) ? (body.goalType as GoalType) : 'custom';
  const checkpointMode = CHECKPOINT_MODES.includes(body.checkpointMode as CheckpointMode)
    ? (body.checkpointMode as CheckpointMode)
    : 'phase';
  const providerKeysRequired = (body.requirements?.providerKeysRequired || [])
    .map((value) => String(value).toLowerCase())
    .filter((value, i, list) => value && list.indexOf(value) === i);
  const invalidProviders = providerKeysRequired.filter(
    (provider) => !SECRET_PROVIDERS.includes(provider as SecretProvider)
  );
  if (invalidProviders.length > 0) {
    return json(
      request,
      env,
      { error: `Unsupported provider in requirements: ${invalidProviders.join(', ')}` },
      400
    );
  }
  const objectiveInput = body.requirements?.objective;
  const hasObjective = Boolean(
    objectiveInput &&
      typeof objectiveInput.metric === 'string' &&
      objectiveInput.metric.trim() &&
      Number.isFinite(Number(objectiveInput.targetValue))
  );
  if (objectiveInput && !hasObjective) {
    return json(request, env, { error: 'Objective requires metric and numeric targetValue' }, 400);
  }

  const objective = hasObjective
    ? {
        metric: objectiveInput!.metric!.trim().slice(0, 120),
        targetValue: Number(objectiveInput!.targetValue),
        unit: (objectiveInput!.unit || '').trim().slice(0, 32) || undefined,
        deadlineDays: Number.isFinite(Number(objectiveInput!.deadlineDays))
          ? Math.min(Math.max(Math.round(Number(objectiveInput!.deadlineDays)), 1), 365)
          : undefined,
        successCriteria: (objectiveInput!.successCriteria || '').trim().slice(0, 400) || undefined,
      }
    : undefined;
  if (objective && objective.targetValue <= 0) {
    return json(request, env, { error: 'Objective targetValue must be greater than 0' }, 400);
  }

  const agentSquad = {
    enabled: body.requirements?.agentSquad?.enabled === true,
    desiredAgents: Math.min(Math.max(Math.round(Number(body.requirements?.agentSquad?.desiredAgents || 1)), 1), 8),
  };
  const autonomousIterationInput = body.requirements?.autonomousIteration;
  const autonomousIteration = {
    enabled:
      objective !== undefined &&
      (autonomousIterationInput?.enabled === true || (autonomousIterationInput?.enabled !== false && Boolean(objective))),
    maxCycles: Math.min(Math.max(Math.round(Number(autonomousIterationInput?.maxCycles || 3)), 1), 12),
  };

  const requirements = {
    providerKeysRequired,
    deployTarget: body.requirements?.deployTarget || 'cloudflare_managed',
    objective,
    agentSquad,
    autonomousIteration,
  };

  const minuteWindow = new Date(Date.now() - 60_000).toISOString();
  const dayWindow = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const perMinute = await env.DB.prepare('SELECT COUNT(*) as count FROM tasks WHERE user_id = ? AND created_at >= ?')
    .bind(requestContext.userId, minuteWindow)
    .first<{ count: number }>();
  if ((perMinute?.count || 0) >= 5) {
    return json(request, env, { error: 'Rate limit exceeded: max 5 goals/minute' }, 429);
  }

  const perDay = await env.DB.prepare('SELECT COUNT(*) as count FROM tasks WHERE user_id = ? AND created_at >= ?')
    .bind(requestContext.userId, dayWindow)
    .first<{ count: number }>();
  if ((perDay?.count || 0) >= 200) {
    return json(request, env, { error: 'Rate limit exceeded: max 200 goals/day' }, 429);
  }

  // ── Free plan: 3 builds/month limit (bypassed for internal users) ────
  const billingAccess = await getBillingAccess(env.DB as any, requestContext.userId, env);
  const userPlan = billingAccess.effectivePlan;
  if (!billingAccess.hasPaidAccess && !billingAccess.hasInternalBypass && userPlan === 'free') {
    const thisMonth = await env.DB
      .prepare("SELECT COUNT(*) as n FROM tasks WHERE user_id = ? AND created_at >= date('now','start of month')")
      .bind(requestContext.userId)
      .first<{ n: number }>();
    if ((thisMonth?.n ?? 0) >= 3) {
      console.log('plan_gate_blocked', { route: 'create_task', userId: requestContext.userId, plan: userPlan, buildsThisMonth: thisMonth?.n });
      return json(request, env, {
        error: 'build_limit_reached',
        plan: userPlan,
        limit: 3,
        message: 'Free tier: 3 builds per month. Complete a paid build to continue.',
      }, 403);
    }
  }

  const taskId = `task_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  console.log('handleCreateTask_db_insert', { taskId, userId: requestContext.userId, goalType, title: title.slice(0, 40) });
  try {
    await env.DB.prepare(
      `INSERT INTO tasks (id, user_id, goal_type, title, description, status, input_data, output_data, plan, current_step, total_steps, artifacts, execution_log, llm_tokens_used, checkpoint_mode, requirements_json, canonical_prd, active_phase, checkpoint_state, pending_comment_count, created_at, started_at, completed_at, error_message)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, '{}', NULL, 0, 0, '[]', '[]', 0, ?, ?, ?, 'define', 'idle', 0, ?, NULL, NULL, NULL)`
    )
      .bind(
        taskId,
        requestContext.userId,
        goalType,
        title,
        body.instruction,
        JSON.stringify(body.inputs || {}),
        checkpointMode,
        JSON.stringify(requirements),
        body.instruction,
        now
      )
      .run();
    console.log('handleCreateTask_db_success', { taskId });
    void recordMetric(env.DB as any, 'task_created', 1, { goal_type: goalType, user_id: requestContext.userId });
  } catch (dbErr) {
    console.error('handleCreateTask_db_error', {
      taskId,
      error: dbErr instanceof Error ? dbErr.message : String(dbErr),
      stack: dbErr instanceof Error ? dbErr.stack : undefined,
    });
    throw dbErr;
  }

  console.log('handleCreateTask_do_start', { taskId });
  const orchestratorId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const orchestrator = env.TASK_ORCHESTRATOR.get(orchestratorId);

  ctx.waitUntil(
    orchestrator.fetch(
      new Request('https://internal/start', {
        method: 'POST',
        body: JSON.stringify({
          taskId,
          userId: requestContext.userId,
          instruction: body.instruction,
          goalType,
          inputs: body.inputs || {},
          checkpointMode,
          requirements,
          canonicalPrd: body.instruction,
          templateSlug: body.templateSlug,
        }),
      })
    )
  );

  return json(
    request,
    env,
    { id: taskId, status: 'pending', goalType, checkpointMode, requirements, message: 'Goal created and queued' },
    201
  );
}

async function handleListTasks(request: Request, env: Env, requestContext: RequestContext): Promise<Response> {
  const url = new URL(request.url);
  const rawLimit = parseInt(url.searchParams.get('limit') || '20', 10);
  const limit = Number.isNaN(rawLimit) ? 20 : Math.min(Math.max(rawLimit, 1), 100);

  // Join with previews table to get preview_url for completed projects
  const result = await env.DB.prepare(
    `SELECT t.id, t.user_id, t.goal_type, t.title, t.description, t.status,
            t.current_step, t.total_steps, t.artifacts, t.llm_tokens_used,
            t.checkpoint_mode, t.requirements_json, t.active_phase,
            t.checkpoint_state, t.pending_comment_count, t.created_at,
            t.updated_at, t.completed_at,
            p.preview_url
     FROM tasks t
     LEFT JOIN previews p ON p.task_id = t.id AND p.id = (
       SELECT id FROM previews WHERE task_id = t.id ORDER BY created_at DESC LIMIT 1
     )
     WHERE t.user_id = ?
     ORDER BY t.created_at DESC
     LIMIT ?`
  )
    .bind(requestContext.userId, limit)
    .all();

  const tasks = result.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    goalType: (r.goal_type as GoalType) || 'custom',
    title: r.title,
    description: r.description,
    status: r.status,
    currentStep: r.current_step,
    totalSteps: r.total_steps,
    artifacts: parseJson((r.artifacts as string) || '[]', []),
    tokensUsed: r.llm_tokens_used,
    checkpointMode: (r.checkpoint_mode as string) || 'phase',
    requirements: parseJson((r.requirements_json as string) || '{}', {}),
    activePhase: r.active_phase || 'define',
    checkpointState: r.checkpoint_state || 'idle',
    pendingCommentCount: r.pending_comment_count || 0,
    previewUrl: r.preview_url || null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    completedAt: r.completed_at,
  }));

  return json(request, env, { tasks });
}

async function handleGetTask(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const r = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?')
    .bind(taskId)
    .first();
  if (!r) return json(request, env, { error: 'Task not found' }, 404);

  return json(request, env, {
    id: r.id,
    userId: r.user_id,
    goalType: (r.goal_type as GoalType) || 'custom',
    title: r.title,
    description: r.description,
    status: r.status,
    plan: parseJson((r.plan as string) || 'null', null),
    currentStep: r.current_step,
    totalSteps: r.total_steps,
    inputData: parseJson((r.input_data as string) || '{}', {}),
    outputData: parseJson((r.output_data as string) || 'null', null),
    artifacts: parseJson((r.artifacts as string) || '[]', []),
    executionLog: parseJson((r.execution_log as string) || '[]', []),
    tokensUsed: r.llm_tokens_used,
    costCents: r.cost_cents,
    checkpointMode: (r.checkpoint_mode as string) || 'phase',
    requirements: parseJson((r.requirements_json as string) || '{}', {}),
    canonicalPrd: r.canonical_prd || r.description,
    activePhase: r.active_phase || 'define',
    checkpointState: r.checkpoint_state || 'idle',
    pendingCommentCount: r.pending_comment_count || 0,
    createdAt: r.created_at,
    startedAt: r.started_at,
    completedAt: r.completed_at,
    errorMessage: r.error_message,
  });
}

async function handleCancelTask(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const existing = await env.DB.prepare('SELECT id, status, checkpoint_state FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId)
    .first<{ id: string; status: string; checkpoint_state: string }>();
  if (!existing) return json(request, env, { error: 'Task not found' }, 404);
  if (existing.status === 'executing' && existing.checkpoint_state !== 'awaiting_input') {
    return json(
      request,
      env,
      { error: 'Task cannot be cancelled mid-phase; wait for the next checkpoint.' },
      409
    );
  }

  await env.DB.prepare('UPDATE tasks SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?')
    .bind('cancelled', new Date().toISOString(), taskId, requestContext.userId)
    .run();

  const orchestratorId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const orchestrator = env.TASK_ORCHESTRATOR.get(orchestratorId);
  await orchestrator.fetch(new Request('https://internal/cancel', { method: 'POST' }));

  return json(request, env, { success: true });
}

async function handleTaskStream(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const orchestratorId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const orchestrator = env.TASK_ORCHESTRATOR.get(orchestratorId);
  const streamHeaders = new Headers(request.headers);
  streamHeaders.set('x-task-id', taskId);
  const streamResponse = await orchestrator.fetch(new Request('https://internal/stream', { headers: streamHeaders }));

  return withCors(
    request,
    env,
    new Response(streamResponse.body, {
      status: streamResponse.status,
      headers: streamResponse.headers,
    })
  );
}

async function handleListTaskFiles(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const preview = await env.DB.prepare(
    'SELECT id, r2_prefix, file_manifest FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
  )
    .bind(taskId)
    .first<{ id: string; r2_prefix: string; file_manifest: string }>();

  if (!preview) {
    return json(request, env, { previewId: null, files: [] });
  }

  let files: unknown;
  try {
    files = JSON.parse(preview.file_manifest || '[]');
  } catch {
    files = [];
  }
  return json(request, env, { previewId: preview.id, files });
}

async function handleGetTaskFile(
  request: Request,
  taskId: string,
  filePath: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const preview = await env.DB.prepare(
    'SELECT r2_prefix FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
  )
    .bind(taskId)
    .first<{ r2_prefix: string }>();

  if (!preview) return json(request, env, { error: 'No preview found' }, 404);

  const safePath = decodeURIComponent(filePath)
    .split('/')
    .filter((s) => s !== '.' && s !== '..' && s !== '')
    .join('/');
  if (!safePath) return json(request, env, { error: 'Invalid path' }, 400);

  const obj = await env.WORKSPACES.get(`${preview.r2_prefix}/${safePath}`);
  if (!obj) return json(request, env, { error: 'File not found' }, 404);

  const text = await obj.text();
  return json(request, env, { path: filePath, content: text });
}

async function handleGetProposalPdf(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const task = await env.DB.prepare(
    'SELECT id, status FROM tasks WHERE id = ? AND user_id = ?'
  ).bind(taskId, requestContext.userId).first<{ id: string; status: string }>();

  if (!task) return json(request, env, { error: 'Task not found' }, 404);
  if (task.status !== 'completed') {
    return json(request, env, { error: 'PDF available after build completes' }, 400);
  }

  const orchestrator = env.TASK_ORCHESTRATOR.get(env.TASK_ORCHESTRATOR.idFromName(taskId));
  const resp = await orchestrator.fetch(
    new Request('https://internal/proposal-pdf', {
      method: 'GET',
      headers: { 'x-task-id': taskId },
    })
  );

  if (!resp.ok) return json(request, env, { error: 'Proposal not available' }, 404);

  const html = await resp.text();
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': 'inline; filename="your-plan.html"',
    },
  });
}

async function handleListTaskComments(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const rows = await env.DB.prepare(
    'SELECT id, task_id, user_id, message, intent, applied_at_checkpoint, created_at, updated_at FROM task_comments WHERE task_id = ? ORDER BY created_at ASC LIMIT 500'
  )
    .bind(taskId)
    .all();

  return json(request, env, {
    comments: rows.results.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      userId: row.user_id,
      message: row.message,
      intent: row.intent,
      appliedAtCheckpoint: row.applied_at_checkpoint,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
  });
}

async function handleCreateTaskComment(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{ message?: string; intent?: CommentIntent }>(request);
  const message = (body.message || '').trim();
  const intent: CommentIntent =
    body.intent === 'change_request' || body.intent === 'note' ? body.intent : 'note';

  if (!message || message.length < 3) {
    return json(request, env, { error: 'Comment message must be at least 3 characters' }, 400);
  }
  if (message.length > 50000) {
    const errorMsg = `Comment message must be 50000 characters or fewer (you sent ${message.length}).`;
    console.error('handleCreateTaskComment_validation_error', {
      userId: requestContext.userId,
      taskId,
      error: errorMsg,
    });
    return json(request, env, { error: errorMsg }, 400);
  }

  const existing = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId)
    .first();
  if (!existing) {
    const access = await resolveTaskAccess(env, taskId, requestContext.userId);
    if (!access || access.role === 'viewer') return json(request, env, { error: 'Task not found' }, 404);
  }

  const id = `cmt_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO task_comments (id, task_id, user_id, message, intent, applied_at_checkpoint, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
  )
    .bind(id, taskId, requestContext.userId, message, intent, now, now)
    .run();

  await env.DB.prepare(
    `UPDATE tasks
     SET pending_comment_count = (
       SELECT COUNT(*) FROM task_comments WHERE task_id = ? AND applied_at_checkpoint IS NULL
     ),
     updated_at = ?
     WHERE id = ?`
  )
    .bind(taskId, now, taskId)
    .run();

  // Track update usage for billing — count change_request comments per billing period
  if (intent === 'change_request') {
    const period = new Date().toISOString().slice(0, 7); // e.g. '2026-03'
    await env.DB.prepare(`
      INSERT INTO update_usage (user_id, billing_period, update_count)
      VALUES (?, ?, 1)
      ON CONFLICT (user_id, billing_period) DO UPDATE SET update_count = update_count + 1
    `).bind(requestContext.userId, period).run();
  }

  // Route to DO iterate when:
  //   (a) the comment intent is 'change_request', OR
  //   (b) the task is already completed and has a deployed preview
  // In both cases, the orchestrator runs a lightweight iterative update
  // rather than a full replay from scratch.
  // Assumption: change_request comments always trigger an iterate cycle even
  // on in-progress tasks; this allows mid-build course-correction.
  const taskRow = await env.DB.prepare('SELECT status FROM tasks WHERE id = ?').bind(taskId).first<{ status: string }>();
  const hasPreview = await env.DB.prepare('SELECT id FROM previews WHERE task_id = ? LIMIT 1').bind(taskId).first();
  const useIterate = intent === 'change_request' || (taskRow?.status === 'completed' && !!hasPreview);

  const orchestrator = env.TASK_ORCHESTRATOR.get(env.TASK_ORCHESTRATOR.idFromName(taskId));
  await orchestrator.fetch(
    new Request(`https://internal/${useIterate ? 'iterate' : 'comment'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        useIterate
          ? { comment: message, instruction: message }
          : { commentId: id, message, intent, userId: requestContext.userId, createdAt: now }
      ),
    })
  );
  console.log('comment_routed_to_do', { taskId, commentId: id, intent, useIterate });
  void recordMetric(env.DB as any, 'comment_queue_count', 1, { taskId, userId: requestContext.userId, intent });

  return json(request, env, { id, taskId, message, intent, createdAt: now }, 201);
}

async function handleTaskRollback(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const existing = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId)
    .first();
  if (!existing) return json(request, env, { error: 'Task not found' }, 404);

  const orchestrator = env.TASK_ORCHESTRATOR.get(env.TASK_ORCHESTRATOR.idFromName(taskId));
  const resp = await orchestrator.fetch(
    new Request('https://internal/rollback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    })
  );
  const result = await resp.json();
  void recordMetric(env.DB as any, 'rollback_count', 1, { taskId, userId: requestContext.userId });
  return json(request, env, result, resp.status);
}

async function handleTaskIntake(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const existing = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId)
    .first();
  if (!existing) return json(request, env, { error: 'Task not found' }, 404);

  const body = (await request.json()) as Record<string, unknown>;
  const orchestrator = env.TASK_ORCHESTRATOR.get(env.TASK_ORCHESTRATOR.idFromName(taskId));
  const resp = await orchestrator.fetch(
    new Request('https://internal/intake', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-task-id': taskId },
      body: JSON.stringify(body),
    })
  );
  const result = await resp.json();
  // Propagate DO status code so frontend can distinguish errors from success
  return json(request, env, result, resp.status);
}

// GAP-004: Approve a plan_only task's plan and continue building in the same project
async function handleApprovePlan(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const existing = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId)
    .first();
  if (!existing) return json(request, env, { error: 'Task not found' }, 404);

  const body = (await request.json()) as { approved?: boolean };
  if (!body.approved) {
    return json(request, env, { error: 'approved must be true' }, 400);
  }

  console.log('plan_approved', { taskId, userId: requestContext.userId });

  // Update DB status to 'building' so the task list reflects the change
  await env.DB.prepare('UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?')
    .bind('building', new Date().toISOString(), taskId)
    .run();

  // Send approve_plan action to the Durable Object via the intake handler
  const orchestrator = env.TASK_ORCHESTRATOR.get(env.TASK_ORCHESTRATOR.idFromName(taskId));
  const resp = await orchestrator.fetch(
    new Request('https://internal/intake', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-task-id': taskId },
      body: JSON.stringify({ type: 'approve_plan' }),
    })
  );
  const result = await resp.json();
  return json(request, env, result, resp.status);
}

async function handleCreatePaymentIntent(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const body = (await request.json()) as { amountCents: number };
  const amountCents = body.amountCents;
  if (!amountCents || amountCents < 50) {
    return json(request, env, { error: 'Invalid amount' }, 400);
  }

  const task = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId)
    .first();
  if (!task) return json(request, env, { error: 'Task not found' }, 404);

  const stripeService = createStripeService(env.STRIPE_SECRET_KEY!);
  const pi = await stripeService.createPaymentIntent(amountCents, taskId, requestContext.userId);

  const now = new Date().toISOString();
  await env.DB.prepare(
    'INSERT INTO build_payments (id, task_id, user_id, stripe_payment_intent_id, amount_cents, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(crypto.randomUUID(), taskId, requestContext.userId, pi.id, amountCents, 'pending', now, now)
    .run();

  void recordMetric(env.DB as any, 'payment_intent_created', amountCents, {
    task_id: taskId,
    user_id: requestContext.userId,
  });

  return json(request, env, { clientSecret: pi.client_secret, publishableKey: env.STRIPE_PUBLISHABLE_KEY });
}

async function handleStripeWebhook(request: Request, env: Env): Promise<Response> {
  const body = await request.text();
  const sig = request.headers.get('stripe-signature');
  if (!sig) return new Response('Missing signature', { status: 400 });

  let event: { id: string; type: string; data: { object: Record<string, unknown> } };
  try {
    const Stripe = (await import('stripe')).default;
    const stripe = new Stripe(env.STRIPE_SECRET_KEY!, {
      apiVersion: '2025-02-24.acacia',
      httpClient: Stripe.createFetchHttpClient(),
    });
    event = (await stripe.webhooks.constructEventAsync(body, sig, env.STRIPE_WEBHOOK_SECRET!)) as unknown as typeof event;
  } catch {
    return new Response('Invalid signature', { status: 400 });
  }

  // Idempotency: skip if we've already processed this event
  try {
    const existing = await env.DB.prepare(
      'SELECT event_id FROM stripe_webhook_events WHERE event_id = ?'
    ).bind(event.id).first();
    if (existing) {
      console.log('stripe_webhook_duplicate', { eventId: event.id, type: event.type });
      return new Response('ok');
    }
    await env.DB.prepare(
      'INSERT INTO stripe_webhook_events (event_id, event_type, processed_at) VALUES (?, ?, ?)'
    ).bind(event.id, event.type, new Date().toISOString()).run();
  } catch {
    // Dedup table may not exist yet — continue processing (at-least-once is fine)
  }

  const now = new Date().toISOString();

  // --- charge.refunded ---
  if (event.type === 'charge.refunded') {
    const pi = (event.data.object as { payment_intent?: string }).payment_intent;
    if (pi) {
      await env.DB.prepare(
        'UPDATE build_payments SET status = ?, updated_at = ? WHERE stripe_payment_intent_id = ?'
      ).bind('refunded', now, pi).run();
      void recordMetric(env.DB as any, 'payment_refunded', 1, { payment_intent: pi });
    }
  }

  // --- payment_intent.succeeded ---
  if (event.type === 'payment_intent.succeeded') {
    const pi = (event.data.object as { id?: string }).id;
    const amount = (event.data.object as { amount?: number }).amount ?? 0;
    if (pi) {
      await env.DB.prepare(
        'UPDATE build_payments SET status = ?, updated_at = ? WHERE stripe_payment_intent_id = ? AND status = ?'
      ).bind('succeeded', now, pi, 'pending').run();
      void recordMetric(env.DB as any, 'payment_succeeded', amount, { payment_intent: pi });
    }
  }

  // --- checkout.session.completed --- Addon purchases (custom-domain, real-database, payments)
  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as {
      id?: string;
      metadata?: { userId?: string; taskId?: string; addonId?: string };
      payment_status?: string;
    };
    const { userId, taskId, addonId } = session.metadata ?? {};
    if (userId && taskId && addonId && session.payment_status === 'paid') {
      try {
        await env.DB.prepare(
          `INSERT OR IGNORE INTO addon_purchases (id, task_id, user_id, addon_id, stripe_session_id, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`
        ).bind(crypto.randomUUID(), taskId, userId, addonId, session.id ?? '', now, now).run();
        console.log('addon_activated', { userId, taskId, addonId, sessionId: session.id });
        void recordMetric(env.DB as any, 'addon_activated', 1, { addon_id: addonId, task_id: taskId });
      } catch (err) {
        // addon_purchases table may not exist yet
        console.warn('addon_activation_failed', {
          userId, taskId, addonId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  // --- customer.subscription.updated --- Plan changes (upgrades/downgrades)
  if (event.type === 'customer.subscription.updated') {
    const sub = event.data.object as {
      id?: string;
      status?: string;
      cancel_at_period_end?: boolean;
    };
    if (sub.id) {
      if (sub.status === 'active' || sub.status === 'trialing') {
        await env.DB.prepare(
          'UPDATE tasks SET hosting_active = 1 WHERE hosting_stripe_sub_id = ?'
        ).bind(sub.id).run();
      } else if (sub.status === 'past_due' || sub.status === 'unpaid') {
        console.log('subscription_past_due', { subscriptionId: sub.id, status: sub.status });
        void recordMetric(env.DB as any, 'subscription_past_due', 1, { subscription_id: sub.id });
      }
      if (sub.cancel_at_period_end) {
        console.log('subscription_pending_cancel', { subscriptionId: sub.id });
        void recordMetric(env.DB as any, 'subscription_pending_cancel', 1, { subscription_id: sub.id });
      }
    }
  }

  // --- customer.subscription.deleted --- Hosting cancellation
  if (event.type === 'customer.subscription.deleted') {
    const subId = (event.data.object as { id?: string }).id;
    if (subId) {
      const result = await env.DB.prepare(
        'UPDATE tasks SET hosting_active = 0 WHERE hosting_stripe_sub_id = ?'
      ).bind(subId).run();
      console.log('hosting_subscription_cancelled', { subscriptionId: subId, rowsAffected: result.meta?.changes ?? 0 });
      void recordMetric(env.DB as any, 'subscription_cancelled', 1, { subscription_id: subId });
    }
  }

  // --- invoice.payment_failed --- Payment failure notification
  if (event.type === 'invoice.payment_failed') {
    const invoice = event.data.object as {
      id?: string;
      customer?: string;
      subscription?: string;
      amount_due?: number;
      attempt_count?: number;
    };
    console.log('invoice_payment_failed', {
      invoiceId: invoice.id,
      customer: invoice.customer,
      subscription: invoice.subscription,
      amountDue: invoice.amount_due,
      attemptCount: invoice.attempt_count,
    });
    void recordMetric(env.DB as any, 'invoice_payment_failed', invoice.amount_due ?? 0, {
      subscription_id: invoice.subscription ?? 'unknown',
      attempt_count: invoice.attempt_count ?? 0,
    });

    // If this is for a hosting subscription, flag it for the user
    if (invoice.subscription) {
      await env.DB.prepare(
        "UPDATE tasks SET hosting_active = 0 WHERE hosting_stripe_sub_id = ? AND hosting_active = 1"
      ).bind(invoice.subscription).run().catch(() => {});
    }
  }

  // --- charge.dispute.created --- Chargeback alert
  if (event.type === 'charge.dispute.created') {
    const dispute = event.data.object as {
      id?: string;
      amount?: number;
      reason?: string;
      payment_intent?: string;
    };
    console.error('charge_dispute_created', {
      disputeId: dispute.id,
      amount: dispute.amount,
      reason: dispute.reason,
      paymentIntent: dispute.payment_intent,
    });
    void recordMetric(env.DB as any, 'charge_dispute', dispute.amount ?? 0, {
      reason: dispute.reason ?? 'unknown',
    });
  }

  // Track all Stripe webhook events for observability
  void recordMetric(env.DB as any, 'stripe_webhook', 1, { event_type: event.type });

  return new Response('ok');
}

async function handleTaskReplan(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{ prdDelta?: string; applyAtCheckpoint?: boolean }>(request);
  const prdDelta = (body.prdDelta || '').trim();
  if (!prdDelta || prdDelta.length < 5) {
    return json(request, env, { error: 'PRD delta must be at least 5 characters' }, 400);
  }
  if (body.applyAtCheckpoint !== true) {
    return json(request, env, { error: 'applyAtCheckpoint must be true' }, 400);
  }

  const owner = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId)
    .first();
  if (!owner) {
    const access = await resolveTaskAccess(env, taskId, requestContext.userId);
    if (!access || access.role === 'viewer') return json(request, env, { error: 'Task not found' }, 404);
  }

  const id = `cmt_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO task_comments (id, task_id, user_id, message, intent, applied_at_checkpoint, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'change_request', NULL, ?, ?)`
  )
    .bind(id, taskId, requestContext.userId, prdDelta, now, now)
    .run();

  await env.DB.prepare(
    `UPDATE tasks
     SET pending_comment_count = (
       SELECT COUNT(*) FROM task_comments WHERE task_id = ? AND applied_at_checkpoint IS NULL
     ),
     updated_at = ?
     WHERE id = ?`
  )
    .bind(taskId, now, taskId)
    .run();

  const orchestrator = env.TASK_ORCHESTRATOR.get(env.TASK_ORCHESTRATOR.idFromName(taskId));
  await orchestrator.fetch(
    new Request('https://internal/replan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commentId: id, prdDelta, userId: requestContext.userId, createdAt: now }),
    })
  );
  void recordMetric(env.DB as any, 'replan_apply_requested', 1, { taskId, userId: requestContext.userId });

  return json(request, env, { accepted: true, id, applyAtCheckpoint: true, queuedAt: now }, 202);
}

async function handleListTaskDeliverables(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const url = new URL(request.url);
  const type = (url.searchParams.get('type') || '').toLowerCase();
  const rawLimit = parseInt(url.searchParams.get('limit') || '30', 10);
  const limit = Number.isNaN(rawLimit) ? 30 : Math.min(Math.max(rawLimit, 1), 200);
  const cursor = url.searchParams.get('cursor');

  const task = await env.DB.prepare('SELECT id, artifacts FROM tasks WHERE id = ?')
    .bind(taskId)
    .first<{ id: string; artifacts: string }>();
  if (!task) return json(request, env, { error: 'Task not found' }, 404);

  const artifactRows = parseJson<Array<Record<string, unknown>>>(task.artifacts || '[]', [])
    .map((artifact) => ({
      id: String(artifact.id || ''),
      taskId,
      type: 'artifact' as const,
      filename: String(artifact.filename || 'artifact'),
      mimeType: String(artifact.mimeType || 'application/octet-stream'),
      size: Number(artifact.size || 0),
      r2Key: String(artifact.r2Key || ''),
      url: `${API_BASE_FROM_REQUEST(request)}/api/tasks/${taskId}`,
      status: 'ready',
      createdAt: String(artifact.createdAt || new Date().toISOString()),
    }))
    .filter((artifact) => artifact.id);

  const previewQuery = cursor
    ? env.DB.prepare(
        `SELECT id, task_id, name, status, framework, preview_url, updated_at, created_at
         FROM previews WHERE task_id = ? AND created_at < ?
         ORDER BY created_at DESC LIMIT ?`
      ).bind(taskId, cursor, limit)
    : env.DB.prepare(
        `SELECT id, task_id, name, status, framework, preview_url, updated_at, created_at
         FROM previews WHERE task_id = ?
         ORDER BY created_at DESC LIMIT ?`
      ).bind(taskId, limit);
  const previews = await previewQuery.all();
  const previewRows = previews.results.map((row) => ({
    id: row.id as string,
    taskId: row.task_id as string,
    type: 'preview' as const,
    filename: (row.name as string) || 'live-preview',
    mimeType: 'text/html',
    size: 0,
    r2Key: '',
    url: `${API_BASE_FROM_REQUEST(request)}${row.preview_url as string}`,
    status: row.status as string,
    framework: row.framework as string,
    createdAt: (row.created_at as string) || new Date().toISOString(),
    updatedAt: row.updated_at as string,
  }));

  let items = [...artifactRows, ...previewRows].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  if (type === 'preview' || type === 'artifact') {
    items = items.filter((item) => item.type === type);
  }
  items = items.slice(0, limit);

  const nextCursor = items.length === limit ? items[items.length - 1].createdAt : null;
  return json(request, env, { deliverables: items, nextCursor });
}

async function handleExportPdf(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const preview = await env.DB.prepare('SELECT preview_url, r2_prefix FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1')
    .bind(taskId).first() as { preview_url: string; r2_prefix: string } | null;
  if (!preview?.preview_url) return json(request, env, { error: 'No preview available' }, 404);

  // Verify the user owns this task or is a collaborator
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const pdfKey = `deliverables/${taskId}/deck-${Date.now()}.pdf`;
  const now = new Date().toISOString();

  // Try to fetch the preview HTML from R2 and generate a printable PDF-ready document
  let pdfBytes: ArrayBuffer | null = null;

  // Strategy 1: If Browser Rendering API binding exists, use it for real PDF
  const browser = (env as unknown as Record<string, unknown>).BROWSER;
  if (browser && typeof (browser as any).newPage === 'function') {
    try {
      const page = await (browser as any).newPage();
      await page.goto(preview.preview_url, { waitUntil: 'networkidle0', timeout: 15000 });
      pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '0.5in', bottom: '0.5in', left: '0.5in', right: '0.5in' },
      });
      await page.close();
      console.log('pdf_export_browser_rendering', { taskId, size: pdfBytes?.byteLength });
    } catch (err) {
      console.warn('pdf_export_browser_rendering_failed', {
        taskId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Strategy 2: Fetch HTML from R2 and create a print-ready HTML document
  // This serves as a fallback that browsers can File > Print > Save as PDF
  if (!pdfBytes) {
    try {
      const htmlObj = await env.WORKSPACES.get(`${preview.r2_prefix}/index.html`);
      if (htmlObj) {
        const originalHtml = await htmlObj.text();
        // Wrap in a print-optimized HTML document
        const printHtml = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Export — ${taskId}</title>
<style>
  @media print {
    body { margin: 0; padding: 20px; }
    @page { size: A4; margin: 0.5in; }
  }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
</style>
</head>
<body>
${originalHtml}
<script>
  // Auto-trigger print dialog for immediate PDF save
  if (window.location.search.includes('autoprint')) {
    window.onload = () => window.print();
  }
</script>
</body>
</html>`;
        pdfBytes = new TextEncoder().encode(printHtml).buffer;
        console.log('pdf_export_html_fallback', { taskId, size: pdfBytes.byteLength });
      }
    } catch (err) {
      console.warn('pdf_export_html_fallback_failed', {
        taskId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (!pdfBytes) {
    return json(request, env, { error: 'Failed to generate PDF — no preview content available' }, 500);
  }

  // Upload to R2
  const contentType = pdfBytes instanceof ArrayBuffer && new Uint8Array(pdfBytes).slice(0, 4).toString() === '37,80,68,70'
    ? 'application/pdf'
    : 'text/html';

  await env.WORKSPACES.put(pdfKey, pdfBytes, {
    httpMetadata: { contentType },
  });

  const downloadUrl = `/api/files/${pdfKey}`;

  await env.DB.prepare(
    'INSERT INTO deliverables (id, task_id, user_id, type, filename, r2_key, download_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(crypto.randomUUID(), taskId, requestContext.userId, 'pdf', 'pitch-deck.pdf', pdfKey, downloadUrl, now).run();

  void recordMetric(env.DB as any, 'pdf_exported', 1, {
    task_id: taskId,
    format: contentType === 'application/pdf' ? 'native_pdf' : 'html_fallback',
  });

  return json(request, env, { downloadUrl, format: contentType === 'application/pdf' ? 'pdf' : 'html' });
}

async function handleExportPptx(
  request: Request, taskId: string, env: Env, requestContext: RequestContext
): Promise<Response> {
  const deck = await env.DB.prepare(
    'SELECT deck_spec_json, brand_kit_json FROM pitch_decks WHERE task_id = ? ORDER BY version DESC LIMIT 1'
  ).bind(taskId).first() as { deck_spec_json: string; brand_kit_json: string | null } | null;
  if (!deck?.deck_spec_json) return json(request, env, { error: 'No deck found' }, 404);

  const task = await env.DB.prepare('SELECT title FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId).first() as { title: string } | null;
  if (!task) return json(request, env, { error: 'Task not found' }, 404);

  const slides = JSON.parse(deck.deck_spec_json) as SlideSpec[];
  const brandKit = deck.brand_kit_json ? JSON.parse(deck.brand_kit_json) : null;

  const { generatePptx } = await import('./presentations/pptx-export');
  const pptxBuffer = await generatePptx(slides, task.title, brandKit);

  const pptxKey = `deliverables/${taskId}/deck-v${Date.now()}.pptx`;
  await env.WORKSPACES.put(pptxKey, pptxBuffer, {
    httpMetadata: { contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  });

  const downloadUrl = `https://preview.agentbox.io/${pptxKey}`;
  const now = new Date().toISOString();
  const deliverableId = crypto.randomUUID();
  await env.DB.prepare(
    'INSERT INTO deliverables (id, task_id, user_id, type, filename, r2_key, download_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(deliverableId, taskId, requestContext.userId, 'pptx', 'pitch-deck.pptx', pptxKey, downloadUrl, now).run();

  return json(request, env, { downloadUrl, deliverableId });
}

/**
 * POST /api/tasks/:id/deck-action
 * Accepts { slideIndex: number, action: string } and reruns the slide-composer
 * for a single slide, returning the updated SlideSpec.
 * Valid actions: rewrite_headline, reduce_text, add_proof, add_citation
 */
async function handleDeckAction(
  request: Request, taskId: string, env: Env, requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await request.json() as { slideIndex?: number; action?: string };
  const { slideIndex, action } = body;
  if (typeof slideIndex !== 'number' || !action) {
    return json(request, env, { error: 'slideIndex (number) and action (string) are required' }, 400);
  }

  const validActions = ['rewrite_headline', 'reduce_text', 'add_proof', 'add_citation', 'add_chart', 'change_layout'];
  if (!validActions.includes(action)) {
    return json(request, env, { error: `Invalid action. Valid: ${validActions.join(', ')}` }, 400);
  }

  // Load the current deck spec from D1
  const deck = await env.DB.prepare(
    'SELECT id, deck_spec_json FROM presentations WHERE task_id = ? ORDER BY version DESC LIMIT 1'
  ).bind(taskId).first() as { id: string; deck_spec_json: string } | null;
  if (!deck?.deck_spec_json) return json(request, env, { error: 'No deck found for this task' }, 404);

  const slides = JSON.parse(deck.deck_spec_json) as SlideSpec[];
  if (slideIndex < 0 || slideIndex >= slides.length) {
    return json(request, env, { error: `slideIndex out of range (0-${slides.length - 1})` }, 400);
  }

  const slide = slides[slideIndex];

  // Forward to the Durable Object to rerun slide-composer for a single slide
  const orchestratorId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const orchestrator = env.TASK_ORCHESTRATOR.get(orchestratorId);

  // Build a targeted rewrite prompt via the DO's claude() method
  const rewritePrompt = `You are an elite slide rewriter. Apply the action "${action}" to this slide.

CURRENT SLIDE (index ${slideIndex}, type: ${slide.slideType}):
Headline: ${slide.headline}
Bullets: ${slide.bullets.join(' | ')}
Visual: ${slide.visualSlot}
Speaker notes: ${slide.speakerNotes}

ACTION: ${action}
${action === 'rewrite_headline' ? 'Rewrite the headline to be clearer, more compelling, max 80 chars.' : ''}
${action === 'reduce_text' ? 'Reduce bullets to max 4, each max 100 chars. Remove fluff.' : ''}
${action === 'add_proof' ? 'Add a concrete data point or proof to support the claim.' : ''}
${action === 'add_citation' ? 'Add a credible citation for the key claim.' : ''}
${action === 'add_chart' ? 'Update the visualSlot with a specific chart description.' : ''}
${action === 'change_layout' ? 'Suggest a different visual layout in visualSlot.' : ''}

Respond with JSON only — one SlideSpec object:
{"index":${slideIndex},"slideType":"${slide.slideType}","headline":"...","bullets":["..."],"visualSlot":"...","speakerNotes":"...","citations":[{"claim":"...","source":"...","url":"..."}],"lintStatus":"pass","lintIssues":[]}`;

  // Use the orchestrator to call claude
  const resp = await orchestrator.fetch(new Request('https://internal/claude', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: rewritePrompt, maxTokens: 2000 }),
  }));

  if (!resp.ok) {
    console.log('[presentation] deck_action_error', { taskId, slideIndex, action, status: resp.status });
    return json(request, env, { error: 'Failed to rewrite slide' }, 500);
  }

  const result = await resp.json() as { text: string };
  const { parseSlideComposerResponse } = await import('./presentations/slide-composer');
  const rewrittenSlides = parseSlideComposerResponse(`[${result.text.match(/\{[\s\S]*\}/)?.[0] ?? '{}'}]`);
  const updatedSlide = rewrittenSlides[0];

  if (updatedSlide) {
    updatedSlide.index = slideIndex;
    updatedSlide.slideType = slide.slideType as any;
    slides[slideIndex] = updatedSlide;

    // Persist updated deck spec
    await env.DB.prepare(
      'UPDATE presentations SET deck_spec_json = ? WHERE id = ?'
    ).bind(JSON.stringify(slides), deck.id).run();

    console.log('[presentation] deck_action_complete', { taskId, slideIndex, action });
  }

  return json(request, env, { slide: updatedSlide ?? slide });
}

async function handleBrandKitUpload(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const formData = await request.formData();
  const logo = formData.get('logo') as File | null;
  let logoUrl: string | undefined;

  if (logo) {
    const ext = logo.name.split('.').pop() || 'png';
    const logoKey = `brand-kits/${taskId}/logo-${Date.now()}.${ext}`;
    await env.WORKSPACES.put(logoKey, await logo.arrayBuffer(), {
      httpMetadata: { contentType: logo.type },
    });
    logoUrl = `https://preview.agentbox.io/${logoKey}`;
  }

  const brandKit = {
    logoUrl,
    primaryColor: (formData.get('primaryColor') as string) || '#1e293b',
    accentColor: (formData.get('accentColor') as string) || '#3b82f6',
    fontFamily: (formData.get('fontFamily') as string) || 'Inter',
  };

  return json(request, env, { brandKit });
}

async function handleGetTaskAnalytics(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  // Get the active preview ID for this task — preview-worker uses it as analytics_events.preview_id
  const taskRow = await env.DB.prepare(
    'SELECT active_preview_id FROM tasks WHERE id = ? AND user_id = ?'
  ).bind(taskId, requestContext.userId).first<{ active_preview_id: string | null }>();

  const previewId = taskRow?.active_preview_id ?? taskId;

  const [dailyRows, referrerRows, totalRow] = await Promise.all([
    env.DB.prepare(
      `SELECT strftime('%Y-%m-%d', created_at) AS day, COUNT(*) AS views
       FROM analytics_events WHERE preview_id = ?
         AND created_at >= datetime('now', '-14 days')
       GROUP BY day ORDER BY day ASC`
    ).bind(previewId).all<{ day: string; views: number }>(),
    env.DB.prepare(
      `SELECT COALESCE(NULLIF(referrer,''),'direct') AS referrer, COUNT(*) AS views
       FROM analytics_events WHERE preview_id = ?
         AND created_at >= datetime('now', '-14 days')
       GROUP BY referrer ORDER BY views DESC LIMIT 10`
    ).bind(previewId).all<{ referrer: string; views: number }>(),
    env.DB.prepare('SELECT COUNT(*) AS total FROM analytics_events WHERE preview_id = ?')
      .bind(previewId).first<{ total: number }>(),
  ]);

  console.log(`analytics_get taskId=${taskId} previewId=${previewId} total=${totalRow?.total ?? 0}`);
  return json(request, env, {
    previewId,
    totalViews: totalRow?.total ?? 0,
    dailyViews: dailyRows.results ?? [],
    topReferrers: referrerRows.results ?? [],
  });
}

/**
 * GET /api/tasks/:taskId/analytics/pageviews
 * Returns page view counts grouped by path and date.
 * Query params: ?days=7 (default 7, max 90)
 */
async function handleGetAnalyticsPageviews(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const taskRow = await env.DB.prepare(
    'SELECT active_preview_id FROM tasks WHERE id = ? AND user_id = ?'
  ).bind(taskId, requestContext.userId).first<{ active_preview_id: string | null }>();
  const previewId = taskRow?.active_preview_id ?? taskId;

  const url = new URL(request.url);
  const days = Math.min(Math.max(parseInt(url.searchParams.get('days') || '7', 10), 1), 90);

  const rows = await env.DB.prepare(
    `SELECT COALESCE(path, '/') AS path, strftime('%Y-%m-%d', created_at) AS day, COUNT(*) AS views
     FROM analytics_events WHERE preview_id = ?
       AND created_at >= datetime('now', '-' || ? || ' days')
     GROUP BY path, day ORDER BY day ASC, views DESC`
  ).bind(previewId, days).all<{ path: string; day: string; views: number }>();

  console.log(`analytics_pageviews taskId=${taskId} previewId=${previewId} days=${days} rows=${rows.results?.length ?? 0}`);
  return json(request, env, { previewId, days, pageviews: rows.results ?? [] });
}

/**
 * GET /api/tasks/:taskId/analytics/summary
 * Returns total views, unique visitors (by ip_hash), top pages, top referrers.
 * Query params: ?days=7 (default 7, max 90)
 */
async function handleGetAnalyticsSummary(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const taskRow = await env.DB.prepare(
    'SELECT active_preview_id FROM tasks WHERE id = ? AND user_id = ?'
  ).bind(taskId, requestContext.userId).first<{ active_preview_id: string | null }>();
  const previewId = taskRow?.active_preview_id ?? taskId;

  const url = new URL(request.url);
  const days = Math.min(Math.max(parseInt(url.searchParams.get('days') || '7', 10), 1), 90);

  const [totalRow, uniqueRow, topPages, topReferrers] = await Promise.all([
    env.DB.prepare(
      `SELECT COUNT(*) AS total FROM analytics_events
       WHERE preview_id = ? AND created_at >= datetime('now', '-' || ? || ' days')`
    ).bind(previewId, days).first<{ total: number }>(),
    env.DB.prepare(
      `SELECT COUNT(DISTINCT ip_hash) AS unique_visitors FROM analytics_events
       WHERE preview_id = ? AND ip_hash != ''
         AND created_at >= datetime('now', '-' || ? || ' days')`
    ).bind(previewId, days).first<{ unique_visitors: number }>(),
    env.DB.prepare(
      `SELECT COALESCE(path, '/') AS path, COUNT(*) AS views FROM analytics_events
       WHERE preview_id = ? AND created_at >= datetime('now', '-' || ? || ' days')
       GROUP BY path ORDER BY views DESC LIMIT 10`
    ).bind(previewId, days).all<{ path: string; views: number }>(),
    env.DB.prepare(
      `SELECT COALESCE(NULLIF(referrer,''),'direct') AS referrer, COUNT(*) AS views
       FROM analytics_events WHERE preview_id = ?
         AND created_at >= datetime('now', '-' || ? || ' days')
       GROUP BY referrer ORDER BY views DESC LIMIT 10`
    ).bind(previewId, days).all<{ referrer: string; views: number }>(),
  ]);

  console.log(`analytics_summary taskId=${taskId} previewId=${previewId} days=${days} total=${totalRow?.total ?? 0}`);
  return json(request, env, {
    previewId,
    days,
    totalViews: totalRow?.total ?? 0,
    uniqueVisitors: uniqueRow?.unique_visitors ?? 0,
    topPages: topPages.results ?? [],
    topReferrers: topReferrers.results ?? [],
  });
}

async function handleGetTaskErrors(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  // Use active_preview_id as the appId (it's the prefix used by preview-worker for per-app tables)
  const taskRow = await env.DB.prepare(
    'SELECT active_preview_id FROM tasks WHERE id = ? AND user_id = ?'
  ).bind(taskId, requestContext.userId).first<{ active_preview_id: string | null }>();

  const appId = taskRow?.active_preview_id ?? taskId;
  if (!appId) return json(request, env, { errors: [] });
  let errors: unknown[] = [];
  try {
    const rows = await env.DB.prepare(
      `SELECT id, path, method, message, created_at FROM "${appId}_errors" ORDER BY created_at DESC LIMIT 50`
    ).all();
    errors = rows.results ?? [];
  } catch { /* table may not exist yet if no errors logged */ }

  return json(request, env, { errors });
}

/**
 * GET /api/tasks/:taskId/auto-fix-history
 * Returns the most recent auto-fix log entries for this task.
 */
async function handleGetAutoFixHistory(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  let fixes: unknown[] = [];
  try {
    const rows = await env.DB.prepare(
      'SELECT * FROM auto_fix_log WHERE task_id = ? ORDER BY created_at DESC LIMIT 20'
    ).bind(taskId).all();
    fixes = rows.results ?? [];
  } catch {
    // Table may not exist yet if auto_fix has never run
  }

  console.log(`auto_fix_history taskId=${taskId} count=${fixes.length}`);
  return json(request, env, { fixes });
}

/**
 * GET /api/tasks/:taskId/backend
 * Returns a list of backend files stored in R2 under tasks/{taskId}/backend/.
 * Returns { available: true, files: [{ path, downloadUrl }] } if files exist,
 * or { available: false } if none are found.
 */
async function handleGetTaskBackendFiles(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const prefix = `tasks/${taskId}/backend/`;
  const list = await env.WORKSPACES.list({ prefix, limit: 100 });

  if (list.objects.length === 0) {
    console.log(`backend_files_unavailable taskId=${taskId}`);
    return json(request, env, { available: false });
  }

  const baseUrl = `${new URL(request.url).origin}/api/tasks/${taskId}/backend/files`;
  const files = list.objects.map((obj) => {
    const relativePath = obj.key.slice(prefix.length);
    return {
      path: relativePath,
      downloadUrl: `${baseUrl}/${encodeURIComponent(relativePath)}`,
    };
  });

  console.log(`backend_files_available taskId=${taskId} count=${files.length}`);
  return json(request, env, { available: true, files });
}

async function handleMeetingDebrief(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = (await request.json()) as { meetingNotes: string; investorType: string };
  if (!body.meetingNotes?.trim()) return json(request, env, { error: 'Meeting notes required' }, 400);

  const DEBRIEF_PROMPT = `You are a pitch coach analyzing a post-meeting debrief.

Investor Type: ${body.investorType ?? 'Unknown'}
Meeting Notes: ${body.meetingNotes.slice(0, 2000)}

Estimate the investor's belief shift during this meeting and recommend specific deck updates.

Respond JSON only:
{
  "initialConviction": 0.0-1.0,
  "finalConviction": 0.0-1.0,
  "primaryShiftDriver": "what moved the needle (or didn't)",
  "unresolvedObjection": "the objection still standing",
  "recommendations": [
    {"slide": "slide name", "action": "specific change", "priority": "high|medium|low"}
  ]
}`;

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-opus-4-6',
      max_tokens: 1000,
      messages: [{ role: 'user', content: DEBRIEF_PROMPT }],
    }),
  });

  const data = (await response.json()) as { content: Array<{ text: string }> };
  const text = data.content[0]?.text ?? '{}';
  let analysis;
  try {
    analysis = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? '{}');
  } catch {
    analysis = { error: 'Could not parse analysis' };
  }

  // Store debrief in build_retry_log (reusing table for meeting debriefs)
  await env.DB.prepare(
    'INSERT INTO build_retry_log (id, task_id, attempt, diagnosis, outcome, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(crypto.randomUUID(), taskId, 0, JSON.stringify(analysis), 'debrief', new Date().toISOString()).run();

  return json(request, env, analysis);
}

async function handleListHumanTasks(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const url = new URL(request.url);
  const status = url.searchParams.get('status');

  const baseSql =
    'SELECT ht.id, ht.goal_id, ht.goal_title, ht.task, ht.reason, ht.context, ht.after_completion, ht.priority, ht.time_sensitive, ht.status, ht.created_at, t.user_id FROM human_tasks ht LEFT JOIN tasks t ON t.id = ht.goal_id LEFT JOIN task_collaborators tc ON tc.task_id = ht.goal_id AND tc.user_id = ? WHERE t.user_id = ? OR tc.user_id = ?';

  const result = status
    ? await env.DB.prepare(`${baseSql} AND ht.status = ? ORDER BY ht.created_at DESC LIMIT 200`)
        .bind(requestContext.userId, requestContext.userId, requestContext.userId, status)
        .all()
    : await env.DB.prepare(`${baseSql} ORDER BY ht.created_at DESC LIMIT 200`)
        .bind(requestContext.userId, requestContext.userId, requestContext.userId)
        .all();

  const humanTasks = result.results.map((r) => ({
    id: r.id,
    goalId: r.goal_id,
    goalTitle: r.goal_title,
    task: r.task,
    reason: r.reason,
    context: r.context,
    afterCompletion: r.after_completion,
    priority: r.priority,
    timeSensitive: Boolean(r.time_sensitive),
    status: r.status,
    createdAt: r.created_at,
  }));

  return json(request, env, { humanTasks });
}

async function handleUpdateHumanTask(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{ status?: 'pending' | 'completed' }>(request);
  if (!body.status || !['pending', 'completed'].includes(body.status)) {
    return json(request, env, { error: 'status must be pending or completed' }, 400);
  }

  const existing = await env.DB.prepare(
    'SELECT ht.id, ht.goal_id FROM human_tasks ht WHERE ht.id = ?'
  )
    .bind(taskId)
    .first<{ id: string; goal_id: string }>();

  if (!existing) return json(request, env, { error: 'Human task not found' }, 404);
  const access = await requireTaskAccessRole(env, existing.goal_id, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Human task not found' }, 404);

  await env.DB.prepare('UPDATE human_tasks SET status = ?, completed_at = ? WHERE id = ?')
    .bind(body.status, body.status === 'completed' ? new Date().toISOString() : null, taskId)
    .run();

  return json(request, env, { success: true });
}

async function handleListTemplates(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const type = url.searchParams.get('type');

  let query = 'SELECT id, type, name, slug, tagline, category, description, goal_prompt, prompt_template, usage_count, icon_emoji, difficulty, estimated_minutes, estimated_steps, estimated_seconds, is_public, is_featured FROM templates WHERE is_public = 1';
  const params: any[] = [];

  if (type === 'project' || type === 'task') {
    query += ' AND type = ?';
    params.push(type);
  }

  query += ' ORDER BY usage_count DESC';

  const result = await env.DB.prepare(query).bind(...params).all();
  const templates = result.results.map((row: any) => ({
    id: typeof row.id === 'string' ? row.id : '',
    type: row.type === 'task' ? 'task' : 'project',
    name: typeof row.name === 'string' ? row.name : '',
    slug: typeof row.slug === 'string' ? row.slug : '',
    tagline: typeof row.tagline === 'string' ? row.tagline : '',
    category: typeof row.category === 'string' ? row.category : '',
    description: typeof row.description === 'string' ? row.description : '',
    promptTemplate: row.prompt_template ?? row.goal_prompt ?? '',
    usageCount: Number(row.usage_count ?? 0),
    difficulty: typeof row.difficulty === 'string' ? row.difficulty : '',
    estimatedMinutes: typeof row.estimated_minutes === 'number' ? row.estimated_minutes : null,
    estimatedSteps: typeof row.estimated_steps === 'number' ? row.estimated_steps : null,
    estimatedSeconds: typeof row.estimated_seconds === 'number' ? row.estimated_seconds : null,
    iconEmoji: typeof row.icon_emoji === 'string' ? row.icon_emoji : '',
    isPublic: row.is_public !== 0,
    isFeatured: row.is_featured === 1,
  }));

  return json(request, env, { templates });
}

async function handleGetTemplate(request: Request, id: string, env: Env): Promise<Response> {
  const r = await env.DB.prepare('SELECT * FROM templates WHERE id = ?').bind(id).first();
  if (!r) {
    return json(request, env, { error: 'Template not found' }, 404);
  }
  return json(request, env, { template: r });
}

async function handleFileUpload(request: Request, env: Env, requestContext: RequestContext): Promise<Response> {
  const formData = await request.formData();
  const entries = formData.getAll('files') as unknown[];
  const files = entries.filter((entry) => typeof entry !== 'string') as Array<{
    name: string;
    type: string;
    size: number;
    stream: () => ReadableStream;
  }>;
  const uploaded: Array<Record<string, unknown>> = [];

  for (const file of files) {
    const fileId = `file_${crypto.randomUUID().slice(0, 12)}`;
    const r2Key = `uploads/${requestContext.userId}/${fileId}/${file.name}`;
    await env.WORKSPACES.put(r2Key, file.stream(), { httpMetadata: { contentType: file.type } });
    uploaded.push({ id: fileId, filename: file.name, mimeType: file.type, size: file.size, r2Key });
  }

  return json(request, env, { files: uploaded });
}

async function handleGetFile(
  request: Request,
  fileId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const list = await env.WORKSPACES.list({ prefix: `uploads/${requestContext.userId}/` });
  const file = list.objects.find((o) => o.key.includes(fileId));
  if (!file) return json(request, env, { error: 'File not found' }, 404);

  const object = await env.WORKSPACES.get(file.key);
  if (!object) return json(request, env, { error: 'File not found' }, 404);

  return withCors(
    request,
    env,
    new Response(object.body, {
      headers: { 'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream' },
    })
  );
}

async function handleListWorkspaceFiles(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const list = await env.WORKSPACES.list({ prefix: `workspaces/${requestContext.userId}/`, limit: 100 });
  const files = list.objects.map((o) => {
    const parts = o.key.split('/');
    return {
      id: o.key,
      filename: parts[parts.length - 1],
      taskId: parts[2],
      size: o.size,
      uploadedAt: o.uploaded.toISOString(),
    };
  });
  return json(request, env, { files });
}

// handleListPreviews, handleGetPreview, handleDeletePreview, handleUpdatePreview
// — moved to ./routes/previews.ts

// handleGetSecretStatus, handleUpsertSecret, handleDeleteSecret, handleGetSecretAuditEvents
// — moved to ./routes/secrets.ts

async function handleGetTaskGraph(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const graph = await env.DB.prepare(
    `SELECT id, task_id, user_id, version, objective_json, strategy_summary, status, metadata_json, created_at, updated_at
     FROM task_graphs
     WHERE task_id = ?
     ORDER BY version DESC
     LIMIT 1`
  )
    .bind(taskId)
    .first<{
      id: string;
      task_id: string;
      user_id: string;
      version: number;
      objective_json: string;
      strategy_summary: string;
      status: string;
      metadata_json: string;
      created_at: string;
      updated_at: string;
    }>()
    .catch(() => null);

  if (!graph) {
    return json(request, env, { graph: null, nodes: [] });
  }

  const nodes = await env.DB.prepare(
    `SELECT id, node_id, label, assigned_agent, objective, success_criteria, iteration_budget, status, dependencies_json, metadata_json, created_at, updated_at
     FROM task_graph_nodes
     WHERE graph_id = ?
     ORDER BY created_at ASC`
  )
    .bind(graph.id)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    graph: {
      id: graph.id,
      taskId: graph.task_id,
      userId: graph.user_id,
      version: graph.version,
      objective: parseJson(graph.objective_json || '{}', {}),
      strategySummary: graph.strategy_summary,
      status: graph.status,
      metadata: parseJson(graph.metadata_json || '{}', {}),
      createdAt: graph.created_at,
      updatedAt: graph.updated_at,
    },
    nodes: nodes.results.map((row) => ({
      id: row.id,
      nodeId: row.node_id,
      label: row.label,
      assignedAgent: row.assigned_agent,
      objective: row.objective,
      successCriteria: row.success_criteria,
      iterationBudget: row.iteration_budget,
      status: row.status,
      dependencies: parseJson((row.dependencies_json as string) || '[]', []),
      metadata: parseJson((row.metadata_json as string) || '{}', {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
  });
}

async function handleDecomposeTaskGraph(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{
    strategySummary?: string;
    objective?: Record<string, unknown>;
    nodes?: Array<{
      nodeId?: string;
      label?: string;
      assignedAgent?: string;
      objective?: string;
      successCriteria?: string;
      iterationBudget?: number;
      dependencies?: string[];
      metadata?: Record<string, unknown>;
    }>;
  }>(request);

  const task = await env.DB.prepare(
    'SELECT id, user_id, title, description, requirements_json FROM tasks WHERE id = ? LIMIT 1'
  )
    .bind(taskId)
    .first<{
      id: string;
      user_id: string;
      title: string;
      description: string;
      requirements_json: string;
    }>();
  if (!task) return json(request, env, { error: 'Task not found' }, 404);

  const requirementPayload = parseJson<{
    objective?: Record<string, unknown>;
    agentSquad?: { enabled?: boolean; desiredAgents?: number };
  }>(task.requirements_json || '{}', {});
  const objectivePayload = body.objective || requirementPayload.objective || {};

  const draftNodes = Array.isArray(body.nodes) && body.nodes.length > 0
    ? body.nodes
    : buildDefaultTaskGraphNodes(task.description, task.title, objectivePayload);

  const normalizedNodes = draftNodes
    .map((node, index) => normalizeTaskGraphNode(node, index))
    .filter((node) => node !== null);

  const validation = validateTaskGraph(normalizedNodes);
  if (!validation.valid) {
    return json(request, env, { error: validation.error || 'Invalid task graph' }, 400);
  }

  const versionRow = await env.DB.prepare(
    'SELECT COALESCE(MAX(version), 0) as maxVersion FROM task_graphs WHERE task_id = ?'
  )
    .bind(taskId)
    .first<{ maxVersion: number }>();
  const version = Number(versionRow?.maxVersion || 0) + 1;
  const graphId = `grf_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  const strategySummary =
    (body.strategySummary || `Decomposed ${task.title} into ${normalizedNodes.length} dependency-aware work nodes.`)
      .trim()
      .slice(0, 600);

  await env.DB.prepare(
    `INSERT INTO task_graphs (id, task_id, user_id, version, objective_json, strategy_summary, status, metadata_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'ready', ?, ?, ?)`
  )
    .bind(
      graphId,
      taskId,
      task.user_id,
      version,
      JSON.stringify(objectivePayload),
      strategySummary,
      JSON.stringify({
        generatedBy: requestContext.userId,
        agentSquadEnabled: requirementPayload.agentSquad?.enabled === true,
      }),
      now,
      now
    )
    .run();

  for (const node of normalizedNodes) {
    await env.DB.prepare(
      `INSERT INTO task_graph_nodes (id, graph_id, task_id, node_id, label, assigned_agent, objective, success_criteria, iteration_budget, status, dependencies_json, metadata_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`
    )
      .bind(
        `gn_${crypto.randomUUID().slice(0, 12)}`,
        graphId,
        taskId,
        node.nodeId,
        node.label,
        node.assignedAgent,
        node.objective,
        node.successCriteria,
        node.iterationBudget,
        JSON.stringify(node.dependencies),
        JSON.stringify(node.metadata || {}),
        now,
        now
      )
      .run();
  }

  await env.DB.prepare(
    'INSERT INTO coordinator_events (id, task_id, user_id, event_type, severity, summary, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(
      `coe_${crypto.randomUUID().slice(0, 12)}`,
      taskId,
      task.user_id,
      'graph_decomposed',
      'info',
      strategySummary,
      JSON.stringify({ graphId, version, nodeCount: normalizedNodes.length, requestedBy: requestContext.userId }),
      now
    )
    .run()
    .catch(() => null);

  return json(request, env, {
    graph: {
      id: graphId,
      taskId,
      userId: task.user_id,
      version,
      objective: objectivePayload,
      strategySummary,
      status: 'ready',
      createdAt: now,
      updatedAt: now,
    },
    nodes: normalizedNodes,
  });
}

async function handleGetCapabilityGraph(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const graphRun = await env.DB.prepare(
    `SELECT id, task_id, user_id, version, status, source_plan_hash, objective_json, metadata_json, created_at, updated_at
     FROM capability_graph_runs
     WHERE task_id = ?
     ORDER BY version DESC, created_at DESC
     LIMIT 1`
  )
    .bind(taskId)
    .first<{
      id: string;
      task_id: string;
      user_id: string;
      version: number;
      status: string;
      source_plan_hash: string | null;
      objective_json: string;
      metadata_json: string;
      created_at: string;
      updated_at: string;
    }>()
    .catch(() => null);

  if (!graphRun) {
    return json(request, env, { graph: null, nodes: [] });
  }

  const nodeRows = await env.DB.prepare(
    `SELECT id, node_order, node_key, action, description, dependencies_json, evaluator_policy_json, runtime_policy_ref, status, retry_count, last_error, output_summary, metadata_json, created_at, updated_at
     FROM capability_graph_nodes
     WHERE graph_run_id = ?
     ORDER BY node_order ASC`
  )
    .bind(graphRun.id)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    graph: {
      id: graphRun.id,
      taskId: graphRun.task_id,
      userId: graphRun.user_id,
      version: Number(graphRun.version || 1),
      status: graphRun.status || 'compiled',
      sourcePlanHash: graphRun.source_plan_hash,
      objective: parseJson(graphRun.objective_json || '{}', {}),
      metadata: parseJson(graphRun.metadata_json || '{}', {}),
      createdAt: graphRun.created_at,
      updatedAt: graphRun.updated_at,
    },
    nodes: nodeRows.results.map((row) => ({
      id: row.id,
      nodeOrder: Number(row.node_order || 0),
      nodeKey: String(row.node_key || ''),
      action: String(row.action || 'generate'),
      description: String(row.description || ''),
      dependencies: parseJson((row.dependencies_json as string) || '[]', []),
      evaluatorPolicy: parseJson((row.evaluator_policy_json as string) || '{}', {}),
      runtimePolicyRef: row.runtime_policy_ref || null,
      status: row.status || 'pending',
      retryCount: Number(row.retry_count || 0),
      lastError: row.last_error || null,
      outputSummary: row.output_summary || null,
      metadata: parseJson((row.metadata_json as string) || '{}', {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
  });
}

async function handleCompileCapabilityGraph(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{
    objective?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
    nodes?: Array<{
      nodeKey?: string;
      action?: string;
      description?: string;
      dependencies?: string[];
      evaluatorPolicy?: Record<string, unknown>;
      runtimePolicyRef?: string;
      metadata?: Record<string, unknown>;
    }>;
  }>(request);

  const task = await env.DB.prepare(
    'SELECT id, user_id, title, description, requirements_json FROM tasks WHERE id = ? LIMIT 1'
  )
    .bind(taskId)
    .first<{ id: string; user_id: string; title: string; description: string; requirements_json: string }>();
  if (!task) return json(request, env, { error: 'Task not found' }, 404);

  const requirements = parseJson<{ objective?: Record<string, unknown> }>(task.requirements_json || '{}', {});
  const objective = body.objective || requirements.objective || {};

  let source = 'request_payload';
  let normalizedNodes: CapabilityGraphNodeRecord[] = [];

  if (Array.isArray(body.nodes) && body.nodes.length > 0) {
    normalizedNodes = body.nodes
      .map((node, index) => normalizeCapabilityGraphNode(node, index))
      .filter((node): node is CapabilityGraphNodeRecord => node !== null);
  } else {
    const latestTaskGraph = await env.DB.prepare(
      `SELECT id
       FROM task_graphs
       WHERE task_id = ?
       ORDER BY version DESC, created_at DESC
       LIMIT 1`
    )
      .bind(taskId)
      .first<{ id: string }>()
      .catch(() => null);

    if (latestTaskGraph?.id) {
      const graphNodeRows = await env.DB.prepare(
        `SELECT node_id, assigned_agent, objective, dependencies_json, metadata_json
         FROM task_graph_nodes
         WHERE graph_id = ?
         ORDER BY created_at ASC`
      )
        .bind(latestTaskGraph.id)
        .all()
        .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

      normalizedNodes = graphNodeRows.results
        .map((row, index) =>
          normalizeCapabilityGraphNode(
            {
              nodeKey: String(row.node_id || `node_${index + 1}`),
              action: inferCapabilityActionFromTaskAgent(String(row.assigned_agent || 'builder')),
              description: String(row.objective || `Execute node ${index + 1}`),
              dependencies: parseJson((row.dependencies_json as string) || '[]', []),
              runtimePolicyRef: String(row.assigned_agent || 'builder'),
              metadata: parseJson((row.metadata_json as string) || '{}', {}),
            },
            index
          )
        )
        .filter((node): node is CapabilityGraphNodeRecord => node !== null);

      source = normalizedNodes.length > 0 ? 'task_graph_nodes' : source;
    }

    if (normalizedNodes.length === 0) {
      const fallbackNodes = buildDefaultTaskGraphNodes(task.description, task.title, objective);
      normalizedNodes = fallbackNodes
        .map((node, index) =>
          normalizeCapabilityGraphNode(
            {
              nodeKey: node.nodeId,
              action: inferCapabilityActionFromTaskAgent(node.assignedAgent),
              description: node.objective,
              dependencies: node.dependencies,
              runtimePolicyRef: node.assignedAgent,
              metadata: node.metadata,
            },
            index
          )
        )
        .filter((node): node is CapabilityGraphNodeRecord => node !== null);
      source = 'default_graph_fallback';
    }
  }

  const validation = validateCapabilityGraphNodes(normalizedNodes);
  if (!validation.valid) {
    return json(request, env, { error: validation.error || 'Invalid capability graph' }, 400);
  }

  const maxVersionRow = await env.DB.prepare(
    'SELECT COALESCE(MAX(version), 0) as maxVersion FROM capability_graph_runs WHERE task_id = ?'
  )
    .bind(taskId)
    .first<{ maxVersion: number }>();
  const nextVersion = Number(maxVersionRow?.maxVersion || 0) + 1;
  const now = new Date().toISOString();
  const graphRunId = `cgr_${crypto.randomUUID().slice(0, 12)}`;
  const sourcePlanHash = deterministicHash(JSON.stringify({ objective, nodes: normalizedNodes }));

  await env.DB.prepare(
    `INSERT INTO capability_graph_runs (id, task_id, user_id, version, status, source_plan_hash, objective_json, metadata_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'compiled', ?, ?, ?, ?, ?)`
  )
    .bind(
      graphRunId,
      taskId,
      task.user_id,
      nextVersion,
      sourcePlanHash,
      JSON.stringify(objective),
      JSON.stringify({
        source,
        compiledBy: requestContext.userId,
        ...((body.metadata as Record<string, unknown>) || {}),
      }),
      now,
      now
    )
    .run();

  for (let i = 0; i < normalizedNodes.length; i += 1) {
    const node = normalizedNodes[i];
    await env.DB.prepare(
      `INSERT INTO capability_graph_nodes (id, graph_run_id, task_id, node_order, node_key, action, description, dependencies_json, evaluator_policy_json, runtime_policy_ref, status, retry_count, last_error, output_summary, metadata_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, NULL, NULL, ?, ?, ?)`
    )
      .bind(
        `cgn_${crypto.randomUUID().slice(0, 12)}`,
        graphRunId,
        taskId,
        i + 1,
        node.nodeKey,
        node.action,
        node.description,
        JSON.stringify(node.dependencies),
        JSON.stringify(node.evaluatorPolicy),
        node.runtimePolicyRef || null,
        JSON.stringify(node.metadata || {}),
        now,
        now
      )
      .run();
  }

  await env.DB.prepare(
    `INSERT INTO coordinator_events (id, task_id, user_id, event_type, severity, summary, payload_json, created_at)
     VALUES (?, ?, ?, 'capability_graph_compiled', 'info', ?, ?, ?)`
  )
    .bind(
      `coe_${crypto.randomUUID().slice(0, 12)}`,
      taskId,
      task.user_id,
      `Capability graph compiled with ${normalizedNodes.length} nodes.`,
      JSON.stringify({ graphRunId, version: nextVersion, source }),
      now
    )
    .run()
    .catch(() => null);

  return json(
    request,
    env,
    {
      graph: {
        id: graphRunId,
        taskId,
        userId: task.user_id,
        version: nextVersion,
        status: 'compiled',
        sourcePlanHash,
        objective,
        metadata: {
          source,
          compiledBy: requestContext.userId,
          ...((body.metadata as Record<string, unknown>) || {}),
        },
        createdAt: now,
        updatedAt: now,
      },
      nodes: normalizedNodes.map((node, index) => ({
        nodeOrder: index + 1,
        ...node,
      })),
    },
    201
  );
}

async function handleRetryCapabilityNode(
  request: Request,
  taskId: string,
  nodeId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const latestRun = await env.DB.prepare(
    `SELECT id
     FROM capability_graph_runs
     WHERE task_id = ?
     ORDER BY version DESC, created_at DESC
     LIMIT 1`
  )
    .bind(taskId)
    .first<{ id: string }>();
  if (!latestRun) return json(request, env, { error: 'Capability graph not found' }, 404);

  const node = await env.DB.prepare(
    `SELECT id, node_key, retry_count, status
     FROM capability_graph_nodes
     WHERE graph_run_id = ?
       AND (id = ? OR node_key = ?)
     LIMIT 1`
  )
    .bind(latestRun.id, nodeId, nodeId)
    .first<{ id: string; node_key: string; retry_count: number; status: string }>();
  if (!node) return json(request, env, { error: 'Capability node not found' }, 404);

  const nextRetryCount = Number(node.retry_count || 0) + 1;
  if (nextRetryCount > 12) {
    return json(request, env, { error: 'Retry budget exhausted for this node' }, 409);
  }

  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE capability_graph_nodes
     SET status = 'pending',
         retry_count = ?,
         last_error = NULL,
         updated_at = ?
     WHERE id = ?`
  )
    .bind(nextRetryCount, now, node.id)
    .run();

  await env.DB.prepare(
    `INSERT INTO coordinator_events (id, task_id, user_id, event_type, severity, summary, payload_json, created_at)
     VALUES (?, ?, ?, 'capability_node_retry', 'info', ?, ?, ?)`
  )
    .bind(
      `coe_${crypto.randomUUID().slice(0, 12)}`,
      taskId,
      requestContext.userId,
      `Capability node retry queued for ${node.node_key}.`,
      JSON.stringify({ nodeId: node.id, nodeKey: node.node_key, retryCount: nextRetryCount }),
      now
    )
    .run()
    .catch(() => null);

  return json(request, env, {
    id: node.id,
    nodeKey: node.node_key,
    status: 'pending',
    retryCount: nextRetryCount,
    updatedAt: now,
  });
}

async function handleGetArtifactEvaluations(
  request: Request,
  taskId: string,
  artifactId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const rows = await env.DB.prepare(
    `SELECT id, graph_node_id, evaluator_name, score, passed, summary, details_json, created_at
     FROM artifact_evaluations
     WHERE task_id = ? AND artifact_id = ?
     ORDER BY created_at DESC
     LIMIT 200`
  )
    .bind(taskId, artifactId)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  const evaluations = rows.results.map((row) => ({
    id: row.id,
    taskId,
    artifactId,
    graphNodeId: row.graph_node_id || null,
    evaluatorName: row.evaluator_name,
    score: Number(row.score || 0),
    passed: Number(row.passed || 0) === 1,
    summary: row.summary || null,
    details: parseJson((row.details_json as string) || '{}', {}),
    createdAt: row.created_at,
  }));
  const passedCount = evaluations.filter((evaluation) => evaluation.passed).length;
  const status =
    evaluations.length === 0 ? 'pending' : passedCount === evaluations.length ? 'pass' : passedCount > 0 ? 'partial' : 'fail';

  return json(request, env, {
    taskId,
    artifactId,
    qualityGateStatus: status,
    evaluations,
    totals: {
      count: evaluations.length,
      passed: passedCount,
      failed: Math.max(0, evaluations.length - passedCount),
    },
  });
}

async function handleGetAgentRuntime(
  request: Request,
  taskId: string,
  agentId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const agent = await env.DB.prepare(
    `SELECT id, user_id, status, sandbox_namespace, metadata_json, created_at, updated_at
     FROM task_agents
     WHERE task_id = ? AND id = ?
     LIMIT 1`
  )
    .bind(taskId, agentId)
    .first<{
      id: string;
      user_id: string;
      status: string;
      sandbox_namespace: string;
      metadata_json: string;
      created_at: string;
      updated_at: string;
    }>();
  if (!agent) return json(request, env, { error: 'Task agent not found' }, 404);

  const runtime = await env.DB.prepare(
    `SELECT id, task_id, user_id, agent_id, sandbox_namespace, filesystem_root, status, resource_budget_json, egress_policy_json, secret_scope_json, last_heartbeat_at, created_at, updated_at
     FROM agent_runtime_instances
     WHERE task_id = ? AND agent_id = ?
     ORDER BY updated_at DESC
     LIMIT 1`
  )
    .bind(taskId, agentId)
    .first<{
      id: string;
      task_id: string;
      user_id: string;
      agent_id: string;
      sandbox_namespace: string;
      filesystem_root: string;
      status: string;
      resource_budget_json: string;
      egress_policy_json: string;
      secret_scope_json: string;
      last_heartbeat_at: string | null;
      created_at: string;
      updated_at: string;
    }>()
    .catch(() => null);

  if (!runtime) {
    return json(request, env, {
      runtime: {
        id: null,
        taskId,
        userId: agent.user_id,
        agentId: agent.id,
        sandboxNamespace: agent.sandbox_namespace,
        filesystemRoot: null,
        status: agent.status || 'unknown',
        resourceBudget: {},
        egressPolicy: {},
        secretScopePolicy: {},
        metadata: parseJson(agent.metadata_json || '{}', {}),
        createdAt: agent.created_at,
        updatedAt: agent.updated_at,
        lastHeartbeatAt: null,
      },
      policies: [],
      auditEvents: [],
    });
  }

  const policyRows = await env.DB.prepare(
    `SELECT id, policy_version, policy_json, enforced_at, created_at
     FROM agent_runtime_policies
     WHERE runtime_instance_id = ?
     ORDER BY policy_version DESC
     LIMIT 20`
  )
    .bind(runtime.id)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  const auditRows = await env.DB.prepare(
    `SELECT id, event_type, payload_json, created_at
     FROM runtime_policy_audit_events
     WHERE runtime_instance_id = ?
     ORDER BY created_at DESC
     LIMIT 40`
  )
    .bind(runtime.id)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    runtime: {
      id: runtime.id,
      taskId: runtime.task_id,
      userId: runtime.user_id,
      agentId: runtime.agent_id,
      sandboxNamespace: runtime.sandbox_namespace,
      filesystemRoot: runtime.filesystem_root,
      status: runtime.status,
      resourceBudget: parseJson(runtime.resource_budget_json || '{}', {}),
      egressPolicy: parseJson(runtime.egress_policy_json || '{}', {}),
      secretScopePolicy: parseJson(runtime.secret_scope_json || '{}', {}),
      createdAt: runtime.created_at,
      updatedAt: runtime.updated_at,
      lastHeartbeatAt: runtime.last_heartbeat_at,
    },
    policies: policyRows.results.map((row) => ({
      id: row.id,
      policyVersion: Number(row.policy_version || 1),
      policy: parseJson((row.policy_json as string) || '{}', {}),
      enforcedAt: row.enforced_at || null,
      createdAt: row.created_at,
    })),
    auditEvents: auditRows.results.map((row) => ({
      id: row.id,
      eventType: row.event_type,
      payload: parseJson((row.payload_json as string) || '{}', {}),
      createdAt: row.created_at,
    })),
  });
}

async function handleUpsertAgentRuntimePolicy(
  request: Request,
  taskId: string,
  agentId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{
    status?: string;
    reason?: string;
    policy?: Record<string, unknown>;
    resourceBudget?: Record<string, unknown>;
    egressPolicy?: Record<string, unknown>;
    secretScopePolicy?: Record<string, unknown>;
  }>(request);

  const agent = await env.DB.prepare(
    `SELECT id, user_id, role, sandbox_namespace
     FROM task_agents
     WHERE task_id = ? AND id = ?
     LIMIT 1`
  )
    .bind(taskId, agentId)
    .first<{ id: string; user_id: string; role: string; sandbox_namespace: string }>();
  if (!agent) return json(request, env, { error: 'Task agent not found' }, 404);

  const now = new Date().toISOString();
  const resourceBudget = sanitizePolicyObject(body.resourceBudget, {
    cpuSeconds: 180,
    memoryMb: 512,
    maxWallClockSeconds: 300,
    maxTokens: 12000,
  });
  const egressPolicy = sanitizePolicyObject(body.egressPolicy, {
    mode: 'allowlist',
    hosts: [],
  });
  const secretScopePolicy = sanitizePolicyObject(body.secretScopePolicy, {
    providers: [],
    mintTtlSeconds: 600,
  });

  let runtime = await env.DB.prepare(
    `SELECT id
     FROM agent_runtime_instances
     WHERE task_id = ? AND agent_id = ?
     ORDER BY updated_at DESC
     LIMIT 1`
  )
    .bind(taskId, agentId)
    .first<{ id: string }>()
    .catch(() => null);

  if (!runtime) {
    runtime = { id: `rti_${crypto.randomUUID().slice(0, 12)}` };
    await env.DB.prepare(
      `INSERT INTO agent_runtime_instances (id, task_id, user_id, agent_id, sandbox_namespace, filesystem_root, status, resource_budget_json, egress_policy_json, secret_scope_json, last_heartbeat_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        runtime.id,
        taskId,
        agent.user_id,
        agent.id,
        agent.sandbox_namespace,
        `/sandboxes/${taskId}/${agentId}`,
        (body.status || 'ready').slice(0, 32),
        JSON.stringify(resourceBudget),
        JSON.stringify(egressPolicy),
        JSON.stringify(secretScopePolicy),
        now,
        now,
        now
      )
      .run();
  } else {
    await env.DB.prepare(
      `UPDATE agent_runtime_instances
       SET status = ?,
           resource_budget_json = ?,
           egress_policy_json = ?,
           secret_scope_json = ?,
           last_heartbeat_at = ?,
           updated_at = ?
       WHERE id = ?`
    )
      .bind(
        (body.status || 'ready').slice(0, 32),
        JSON.stringify(resourceBudget),
        JSON.stringify(egressPolicy),
        JSON.stringify(secretScopePolicy),
        now,
        now,
        runtime.id
      )
      .run();
  }

  const maxVersionRow = await env.DB.prepare(
    'SELECT COALESCE(MAX(policy_version), 0) as maxVersion FROM agent_runtime_policies WHERE runtime_instance_id = ?'
  )
    .bind(runtime.id)
    .first<{ maxVersion: number }>();
  const policyVersion = Number(maxVersionRow?.maxVersion || 0) + 1;
  const policyId = `rtp_${crypto.randomUUID().slice(0, 12)}`;
  const policy = sanitizePolicyObject(body.policy, {
    role: agent.role,
    resourceBudget,
    egressPolicy,
    secretScopePolicy,
    reason: (body.reason || 'Policy updated via API').slice(0, 300),
    updatedBy: requestContext.userId,
  });

  await env.DB.prepare(
    `INSERT INTO agent_runtime_policies (id, runtime_instance_id, task_id, user_id, agent_id, policy_version, policy_json, enforced_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(policyId, runtime.id, taskId, agent.user_id, agent.id, policyVersion, JSON.stringify(policy), now, now)
    .run();

  await env.DB.prepare(
    `INSERT INTO runtime_policy_audit_events (id, runtime_instance_id, task_id, user_id, event_type, payload_json, created_at)
     VALUES (?, ?, ?, ?, 'policy_upserted', ?, ?)`
  )
    .bind(
      `rpa_${crypto.randomUUID().slice(0, 12)}`,
      runtime.id,
      taskId,
      requestContext.userId,
      JSON.stringify({
        policyId,
        policyVersion,
        status: (body.status || 'ready').slice(0, 32),
        reason: (body.reason || 'Policy updated via API').slice(0, 300),
      }),
      now
    )
    .run();

  void recordMetric(env.DB as any, 'runtime_policy_upsert_count', 1, {
    taskId,
    agentId,
    policyVersion,
  });

  return json(
    request,
    env,
    {
      runtimeInstanceId: runtime.id,
      policyId,
      policyVersion,
      status: (body.status || 'ready').slice(0, 32),
      enforcedAt: now,
    },
    201
  );
}

async function handleListTaskAgentMemory(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const url = new URL(request.url);
  const agentId = (url.searchParams.get('agentId') || '').trim();
  const memoryKey = (url.searchParams.get('key') || '').trim();
  const rawLimit = Number(url.searchParams.get('limit') || '100');
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.round(rawLimit), 1), 500) : 100;

  let sql = `SELECT id, task_id, user_id, agent_id, memory_key, value_json, scope, updated_at, created_at
             FROM agent_memory_entries
             WHERE task_id = ?`;
  const bindValues: Array<string | number> = [taskId];
  if (agentId) {
    sql += ' AND agent_id = ?';
    bindValues.push(agentId);
  }
  if (memoryKey) {
    sql += ' AND memory_key = ?';
    bindValues.push(memoryKey);
  }
  sql += ' ORDER BY updated_at DESC LIMIT ?';
  bindValues.push(limit);

  const rows = await env.DB.prepare(sql)
    .bind(...bindValues)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    entries: rows.results.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      userId: row.user_id,
      agentId: row.agent_id,
      key: row.memory_key,
      value: parseJson((row.value_json as string) || '{}', {}),
      scope: row.scope,
      updatedAt: row.updated_at,
      createdAt: row.created_at,
    })),
  });
}

async function handleUpsertTaskAgentMemory(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{
    agentId?: string;
    key?: string;
    value?: Record<string, unknown>;
    scope?: 'task' | 'goal' | 'global';
  }>(request);

  const agentId = (body.agentId || '').trim();
  const key = (body.key || '').trim();
  const scope = body.scope === 'goal' || body.scope === 'global' ? body.scope : 'task';
  if (!agentId) return json(request, env, { error: 'agentId is required' }, 400);
  if (!key || key.length > 120) return json(request, env, { error: 'key is required (max 120 chars)' }, 400);

  const agentExists = await isTaskAgentIdentity(env, taskId, agentId);
  if (!agentExists) return json(request, env, { error: 'agentId is not part of this task' }, 400);

  const now = new Date().toISOString();
  const id = `mem_${crypto.randomUUID().slice(0, 12)}`;
  await env.DB.prepare(
    `INSERT INTO agent_memory_entries (id, task_id, user_id, agent_id, memory_key, value_json, scope, updated_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(task_id, agent_id, memory_key) DO UPDATE SET
       value_json = excluded.value_json,
       scope = excluded.scope,
       updated_at = excluded.updated_at`
  )
    .bind(id, taskId, requestContext.userId, agentId, key, JSON.stringify(body.value || {}), scope, now, now)
    .run();

  void recordMetric(env.DB as any, 'agent_memory_upsert_count', 1, { taskId, agentId, key, scope });
  return json(request, env, { taskId, agentId, key, scope, updatedAt: now }, 201);
}

async function handleListTaskMessages(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const url = new URL(request.url);
  const fromAgentId = (url.searchParams.get('fromAgentId') || '').trim();
  const toAgentId = (url.searchParams.get('toAgentId') || '').trim();
  const status = (url.searchParams.get('status') || '').trim();
  const rawLimit = Number(url.searchParams.get('limit') || '100');
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.round(rawLimit), 1), 500) : 100;

  let sql = `SELECT id, task_id, user_id, from_agent_id, to_agent_id, message_type, payload_json, status, created_at, delivered_at
             FROM agent_messages
             WHERE task_id = ?`;
  const bindValues: Array<string | number> = [taskId];
  if (fromAgentId) {
    sql += ' AND from_agent_id = ?';
    bindValues.push(fromAgentId);
  }
  if (toAgentId) {
    sql += ' AND to_agent_id = ?';
    bindValues.push(toAgentId);
  }
  if (status) {
    sql += ' AND status = ?';
    bindValues.push(status);
  }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  bindValues.push(limit);

  const rows = await env.DB.prepare(sql)
    .bind(...bindValues)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    messages: rows.results.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      userId: row.user_id,
      fromAgentId: row.from_agent_id,
      toAgentId: row.to_agent_id,
      type: row.message_type,
      payload: parseJson((row.payload_json as string) || '{}', {}),
      status: row.status,
      createdAt: row.created_at,
      deliveredAt: row.delivered_at,
    })),
  });
}

async function handleCreateTaskMessage(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{
    fromAgentId?: string;
    toAgentId?: string;
    type?: string;
    payload?: Record<string, unknown>;
  }>(request);

  const fromAgentId = (body.fromAgentId || '').trim();
  const toAgentId = (body.toAgentId || '').trim();
  const type = (body.type || '').trim().slice(0, 80) || 'progress_update';
  if (!fromAgentId || !toAgentId) return json(request, env, { error: 'fromAgentId and toAgentId are required' }, 400);

  const fromExists = await isTaskAgentIdentity(env, taskId, fromAgentId);
  const toExists = await isTaskAgentIdentity(env, taskId, toAgentId);
  if (!fromExists || !toExists) {
    return json(request, env, { error: 'Message participants must belong to this task or be coordinator/system' }, 400);
  }

  const id = `msg_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO agent_messages (id, task_id, user_id, from_agent_id, to_agent_id, message_type, payload_json, status, created_at, delivered_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?, NULL)`
  )
    .bind(id, taskId, requestContext.userId, fromAgentId, toAgentId, type, JSON.stringify(body.payload || {}), now)
    .run();

  void recordMetric(env.DB as any, 'agent_message_created_count', 1, { taskId, fromAgentId, toAgentId, type });
  return json(request, env, {
    id,
    taskId,
    fromAgentId,
    toAgentId,
    type,
    payload: body.payload || {},
    status: 'queued',
    createdAt: now,
  }, 201);
}

async function handleGetTaskCoordinator(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const task = await env.DB.prepare('SELECT status, output_data FROM tasks WHERE id = ? LIMIT 1')
    .bind(taskId)
    .first<{ status: string; output_data: string }>();

  const outputData = parseJson<Record<string, unknown>>(task?.output_data || '{}', {});
  const coordinatorState = parseJson<Record<string, unknown>>(JSON.stringify(outputData.coordinator || {}), {});

  const rows = await env.DB.prepare(
    `SELECT id, event_type, severity, summary, payload_json, created_at
     FROM coordinator_events
     WHERE task_id = ?
     ORDER BY created_at DESC
     LIMIT 40`
  )
    .bind(taskId)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    status: task?.status || 'unknown',
    coordinator: coordinatorState,
    events: rows.results.map((row) => ({
      id: row.id,
      type: row.event_type,
      severity: row.severity,
      summary: row.summary,
      payload: parseJson((row.payload_json as string) || '{}', {}),
      createdAt: row.created_at,
    })),
  });
}

async function handleGetTaskCosts(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const task = await env.DB.prepare('SELECT id, llm_tokens_used, cost_cents, status FROM tasks WHERE id = ? LIMIT 1')
    .bind(taskId)
    .first<{ id: string; llm_tokens_used: number; cost_cents: number; status: string }>();
  if (!task) return json(request, env, { error: 'Task not found' }, 404);

  const rows = await env.DB.prepare(
    `SELECT id, step_number, action, agent_role, token_count, cost_cents, metadata_json, created_at
     FROM task_cost_events
     WHERE task_id = ?
     ORDER BY created_at DESC
     LIMIT 200`
  )
    .bind(taskId)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  const byAgentRole: Record<string, { tokens: number; costCents: number }> = {};
  for (const row of rows.results) {
    const role = String(row.agent_role || 'unknown');
    if (!byAgentRole[role]) byAgentRole[role] = { tokens: 0, costCents: 0 };
    byAgentRole[role].tokens += Number(row.token_count || 0);
    byAgentRole[role].costCents += Number(row.cost_cents || 0);
  }

  return json(request, env, {
    summary: {
      taskId,
      status: task.status,
      totalTokens: Number(task.llm_tokens_used || 0),
      totalCostCents: Number(task.cost_cents || 0),
      totalCostUsd: Number(task.cost_cents || 0) / 100,
      byAgentRole,
    },
    events: rows.results.map((row) => ({
      id: row.id,
      stepNumber: row.step_number,
      action: row.action,
      agentRole: row.agent_role,
      tokenCount: Number(row.token_count || 0),
      costCents: Number(row.cost_cents || 0),
      metadata: parseJson((row.metadata_json as string) || '{}', {}),
      createdAt: row.created_at,
    })),
  });
}

async function handleSandboxStatus(
  request: Request,
  userIdPath: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const decodedUserId = decodeURIComponent(userIdPath);
  if (decodedUserId !== requestContext.userId) {
    return json(request, env, { error: 'Forbidden' }, 403);
  }

  const sandbox = await env.DB.prepare(
    'SELECT id, user_id, environment, namespace, status, metadata_json, created_at, updated_at FROM user_sandboxes WHERE user_id = ? AND environment = ? LIMIT 1'
  )
    .bind(requestContext.userId, env.ENVIRONMENT || 'production')
    .first();

  const orphanCountRow = await env.DB.prepare(
    `SELECT COUNT(*) as count
     FROM previews
     WHERE user_id = ? AND status = 'live' AND created_at < datetime('now', '-7 day')`
  )
    .bind(requestContext.userId)
    .first<{ count: number }>();

  return json(request, env, {
    sandbox: sandbox
      ? {
          id: sandbox.id,
          userId: sandbox.user_id,
          environment: sandbox.environment,
          namespace: sandbox.namespace,
          status: sandbox.status,
          metadata: parseJson((sandbox.metadata_json as string) || '{}', {}),
          createdAt: sandbox.created_at,
          updatedAt: sandbox.updated_at,
        }
      : null,
    monitoring: {
      orphanPreviewCount: orphanCountRow?.count || 0,
    },
  });
}

async function handleSandboxReconcile(
  request: Request,
  userIdPath: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const decodedUserId = decodeURIComponent(userIdPath);
  if (decodedUserId !== requestContext.userId) {
    return json(request, env, { error: 'Forbidden' }, 403);
  }

  const environment = env.ENVIRONMENT || 'production';
  const existing = await env.DB.prepare(
    'SELECT id, namespace, status FROM user_sandboxes WHERE user_id = ? AND environment = ? LIMIT 1'
  )
    .bind(requestContext.userId, environment)
    .first<{ id: string; namespace: string; status: string }>();

  if (existing) {
    await logSandboxEvent(env, requestContext.userId, existing.id, 'reconcile', 'ready', {
      namespace: existing.namespace,
      reason: 'already_exists',
    });
    return json(request, env, {
      sandboxId: existing.id,
      namespace: existing.namespace,
      status: existing.status,
      created: false,
    });
  }

  const sandboxId = `sbx_${crypto.randomUUID().slice(0, 12)}`;
  const namespace = `${environment}_${requestContext.userId.replace(/[^a-z0-9_-]/gi, '_').slice(0, 28)}`;
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO user_sandboxes (id, user_id, environment, namespace, status, metadata_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'ready', ?, ?, ?)`
  )
    .bind(sandboxId, requestContext.userId, environment, namespace, JSON.stringify({ managed: true }), now, now)
    .run();
  await logSandboxEvent(env, requestContext.userId, sandboxId, 'reconcile', 'created', {
    namespace,
    environment,
  });

  return json(request, env, { sandboxId, namespace, status: 'ready', created: true });
}

async function handleSandboxTeardown(
  request: Request,
  sandboxId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const sandbox = await env.DB.prepare(
    'SELECT id, user_id, environment, namespace, status FROM user_sandboxes WHERE id = ? LIMIT 1'
  )
    .bind(sandboxId)
    .first<{ id: string; user_id: string; environment: string; namespace: string; status: string }>();
  if (!sandbox || sandbox.user_id !== requestContext.userId) {
    return json(request, env, { error: 'Sandbox not found' }, 404);
  }

  await env.DB.prepare('UPDATE user_sandboxes SET status = ?, updated_at = ? WHERE id = ?')
    .bind('teardown_requested', new Date().toISOString(), sandbox.id)
    .run();
  await logSandboxEvent(env, requestContext.userId, sandbox.id, 'teardown', 'requested', {
    namespace: sandbox.namespace,
  });

  return json(request, env, {
    sandboxId: sandbox.id,
    status: 'teardown_requested',
    message: 'Sandbox teardown recorded. Execute platform cleanup in operator workflow.',
  });
}

async function handleSyntheticFailure(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const token = request.headers.get('x-ops-token');
  if (!env.OPS_TRIGGER_TOKEN || token !== env.OPS_TRIGGER_TOKEN) {
    return json(request, env, { error: 'Not found' }, 404);
  }

  const body = await readJsonBody<{ mode?: 'log_only' | 'runtime_error'; detail?: string }>(request);
  const mode = body.mode || 'runtime_error';
  const detail = body.detail || 'Synthetic incident validation trigger';
  const eventId = `alert_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO alert_validation_events (id, environment, status, channel, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(
      eventId,
      env.ENVIRONMENT || 'production',
      mode === 'runtime_error' ? 'triggered' : 'logged',
      'cloudflare',
      JSON.stringify({ detail, requestedBy: requestContext.userId, mode }),
      now
    )
    .run();

  if (env.SLACK_ALERT_WEBHOOK) {
    await fetch(env.SLACK_ALERT_WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `[agentbox synthetic alert] env=${env.ENVIRONMENT || 'production'} mode=${mode} id=${eventId} detail=${detail}`,
      }),
    }).catch(() => {
      // Slack integration is best-effort in synthetic mode.
    });
    await env.DB.prepare(
      'UPDATE alert_validation_events SET channel = ?, payload_json = ? WHERE id = ?'
    )
      .bind(
        'cloudflare+slack',
        JSON.stringify({ detail, requestedBy: requestContext.userId, mode, slackAttempted: true }),
        eventId
      )
      .run();
  }

  void recordMetric(env.DB as any, mode === 'runtime_error' ? 'synthetic_failure_triggered' : 'synthetic_failure_logged', 1, {
    environment: env.ENVIRONMENT || 'production',
  });

  if (mode === 'runtime_error') {
    console.error('synthetic_failure_triggered', { eventId, detail, requestedBy: requestContext.userId });
    return json(
      request,
      env,
      {
        eventId,
        status: 'triggered',
        detail,
        message: 'Synthetic runtime failure triggered for alert-path validation.',
      },
      500
    );
  }

  return json(request, env, {
    eventId,
    status: 'logged',
    detail,
    message: 'Synthetic alert event recorded without runtime failure.',
  });
}

// handleAnalyticsEvents, handleAnalyticsFunnel, handleAnalyticsRetention, handleAnalyticsErrors
// — moved to ./routes/analytics.ts

async function handleListTaskAgents(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const rows = await env.DB.prepare(
    `SELECT id, task_id, user_id, role, assigned_goal, status, sandbox_namespace, latest_output, metadata_json, created_at, updated_at
     FROM task_agents
     WHERE task_id = ?
     ORDER BY created_at ASC`
  )
    .bind(taskId)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    agents: rows.results.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      userId: row.user_id,
      role: row.role,
      assignedGoal: row.assigned_goal,
      status: row.status,
      sandboxNamespace: row.sandbox_namespace,
      latestOutput: row.latest_output,
      metadata: parseJson((row.metadata_json as string) || '{}', {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
  });
}

async function handleListTaskObjectiveIterations(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const rows = await env.DB.prepare(
    `SELECT id, task_id, cycle_number, target_value, current_value, reached, summary, created_at
     FROM task_objective_iterations
     WHERE task_id = ?
     ORDER BY cycle_number DESC
     LIMIT 50`
  )
    .bind(taskId)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    iterations: rows.results.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      cycleNumber: row.cycle_number,
      targetValue: row.target_value,
      currentValue: row.current_value,
      reached: Boolean(row.reached),
      summary: row.summary,
      createdAt: row.created_at,
    })),
  });
}

async function handleListTaskCollaborators(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const rows = await env.DB.prepare(
    'SELECT id, task_id, user_id, role, created_at FROM task_collaborators WHERE task_id = ? ORDER BY created_at ASC'
  )
    .bind(taskId)
    .all();

  return json(request, env, {
    collaborators: rows.results.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      userId: row.user_id,
      role: row.role,
      createdAt: row.created_at,
    })),
  });
}

async function handleAddTaskCollaborator(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'owner');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{ userId?: string; role?: 'viewer' | 'editor' }>(request);
  const collaboratorId = (body.userId || '').trim().toLowerCase();
  const role = body.role === 'editor' ? 'editor' : 'viewer';
  if (!collaboratorId) return json(request, env, { error: 'userId is required' }, 400);

  await env.DB.prepare(
    `INSERT INTO task_collaborators (id, task_id, user_id, role, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(task_id, user_id) DO UPDATE SET role = excluded.role`
  )
    .bind(`col_${crypto.randomUUID().slice(0, 12)}`, taskId, collaboratorId, role, new Date().toISOString())
    .run();

  return json(request, env, { taskId, userId: collaboratorId, role, added: true }, 201);
}

async function handleRemoveTaskCollaborator(
  request: Request,
  taskId: string,
  collaboratorIdPath: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'owner');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const collaboratorId = collaboratorIdPath.trim().toLowerCase();
  if (!collaboratorId) return json(request, env, { error: 'userId is required' }, 400);
  if (collaboratorId === requestContext.userId.toLowerCase()) {
    return json(request, env, { error: 'Owner cannot remove themself' }, 400);
  }

  await env.DB.prepare('DELETE FROM task_collaborators WHERE task_id = ? AND user_id = ?')
    .bind(taskId, collaboratorId)
    .run();

  return json(request, env, { taskId, userId: collaboratorId, removed: true });
}

async function handleListTaskCollaboratorInvites(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const rows = await env.DB.prepare(
    `SELECT id, task_id, invited_by_user_id, invitee_user_id, role, status, note, created_at, expires_at, responded_at
     FROM task_collaborator_invites
     WHERE task_id = ?
     ORDER BY created_at DESC
     LIMIT 200`
  )
    .bind(taskId)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    invites: rows.results.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      invitedByUserId: row.invited_by_user_id,
      inviteeUserId: row.invitee_user_id,
      role: row.role,
      status: row.status,
      note: row.note,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      respondedAt: row.responded_at,
    })),
  });
}

async function handleCreateTaskCollaboratorInvite(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'owner');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{ inviteeUserId?: string; role?: 'viewer' | 'editor'; note?: string; expiresInHours?: number }>(
    request
  );
  const inviteeUserId = (body.inviteeUserId || '').trim().toLowerCase();
  const role = body.role === 'editor' ? 'editor' : 'viewer';
  const note = (body.note || '').trim().slice(0, 300);
  if (!inviteeUserId) return json(request, env, { error: 'inviteeUserId is required' }, 400);
  if (inviteeUserId === requestContext.userId.toLowerCase()) {
    return json(request, env, { error: 'Cannot invite yourself' }, 400);
  }

  const existingAccess = await resolveTaskAccess(env, taskId, inviteeUserId);
  if (existingAccess) {
    return json(request, env, { error: 'User already has collaborator access' }, 409);
  }

  const inviteId = `tin_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date();
  const expiresHours = Math.min(Math.max(Math.floor(Number(body.expiresInHours || 168)), 1), 24 * 30);
  const expiresAt = new Date(now.getTime() + expiresHours * 60 * 60 * 1000).toISOString();

  await env.DB.prepare(
    `INSERT INTO task_collaborator_invites
      (id, task_id, invited_by_user_id, invitee_user_id, role, status, note, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?)
     ON CONFLICT(task_id, invitee_user_id) WHERE status = 'pending'
     DO UPDATE SET role = excluded.role, note = excluded.note, expires_at = excluded.expires_at, created_at = excluded.created_at, invited_by_user_id = excluded.invited_by_user_id`
  )
    .bind(inviteId, taskId, requestContext.userId, inviteeUserId, role, note || null, now.toISOString(), expiresAt)
    .run();

  return json(
    request,
    env,
    {
      id: inviteId,
      taskId,
      invitedByUserId: requestContext.userId,
      inviteeUserId,
      role,
      status: 'pending',
      note: note || null,
      createdAt: now.toISOString(),
      expiresAt,
    },
    201
  );
}

async function handleAcceptTaskCollaboratorInvite(
  request: Request,
  taskId: string,
  inviteId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const invite = await env.DB.prepare(
    `SELECT id, task_id, invitee_user_id, role, status, expires_at
     FROM task_collaborator_invites
     WHERE id = ? AND task_id = ?
     LIMIT 1`
  )
    .bind(inviteId, taskId)
    .first<{
      id: string;
      task_id: string;
      invitee_user_id: string;
      role: 'viewer' | 'editor';
      status: CollaboratorInviteStatus;
      expires_at: string | null;
    }>();

  if (!invite) return json(request, env, { error: 'Invite not found' }, 404);
  if (invite.invitee_user_id !== requestContext.userId.toLowerCase()) {
    return json(request, env, { error: 'Only the invited user can accept this invite' }, 403);
  }
  if (invite.status !== 'pending') return json(request, env, { error: `Invite is already ${invite.status}` }, 409);
  if (invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()) {
    await env.DB.prepare(
      'UPDATE task_collaborator_invites SET status = ?, responded_at = ? WHERE id = ?'
    )
      .bind('expired', new Date().toISOString(), inviteId)
      .run();
    return json(request, env, { error: 'Invite has expired' }, 410);
  }

  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO task_collaborators (id, task_id, user_id, role, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(task_id, user_id) DO UPDATE SET role = excluded.role`
    ).bind(`col_${crypto.randomUUID().slice(0, 12)}`, taskId, invite.invitee_user_id, invite.role, now),
    env.DB.prepare(
      'UPDATE task_collaborator_invites SET status = ?, responded_at = ? WHERE id = ?'
    ).bind('accepted', now, inviteId),
  ]);

  return json(request, env, {
    inviteId,
    taskId,
    userId: invite.invitee_user_id,
    role: invite.role,
    accepted: true,
    acceptedAt: now,
  });
}

async function handleRevokeTaskCollaboratorInvite(
  request: Request,
  taskId: string,
  inviteId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'owner');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const invite = await env.DB.prepare(
    'SELECT status FROM task_collaborator_invites WHERE id = ? AND task_id = ? LIMIT 1'
  )
    .bind(inviteId, taskId)
    .first<{ status: CollaboratorInviteStatus }>();
  if (!invite) return json(request, env, { error: 'Invite not found' }, 404);
  if (invite.status !== 'pending') return json(request, env, { error: `Invite is already ${invite.status}` }, 409);

  const now = new Date().toISOString();
  await env.DB.prepare(
    'UPDATE task_collaborator_invites SET status = ?, responded_at = ? WHERE id = ?'
  )
    .bind('revoked', now, inviteId)
    .run();

  return json(request, env, { inviteId, taskId, revoked: true, revokedAt: now });
}

// handleServePreview, mimeTypeFromPath — moved to ./routes/previews.ts

async function requireAuth(request: Request, env: Env, path: string): Promise<AuthResult> {
  if (path === '/api/health' || path.startsWith('/preview/')) {
    return { ok: true, userId: 'public' };
  }

  const devBypass = env.DEV_BYPASS_AUTH === 'true';
  if (devBypass) {
    return { ok: true, userId: request.headers.get('x-user-id') || 'dev-user' };
  }

  const requireAccess = env.REQUIRE_CLOUDFLARE_ACCESS !== 'false';
  const enableClerk = env.ENABLE_CLERK_AUTH === 'true';
  const isOpsPath = path.startsWith('/api/ops/');
  const bearerToken = readBearerToken(request);

  if (isOpsPath) {
    if (requireAccess) {
      return verifyCloudflareAccessJwt(request, env);
    }
    if (enableClerk) {
      return verifyClerkJwt(request, env);
    }

    const fallbackOpsUserId = request.headers.get('x-user-id');
    if (!fallbackOpsUserId) {
      return { ok: false, status: 401, error: 'Missing user identity' };
    }
    return { ok: true, userId: fallbackOpsUserId };
  }

  if (enableClerk && bearerToken) {
    const clerkAuth = await verifyClerkJwt(request, env);
    if (clerkAuth.ok) return clerkAuth;
    if (!requireAccess) return clerkAuth;
  }

  if (requireAccess) {
    return verifyCloudflareAccessJwt(request, env);
  }

  if (enableClerk) {
    return { ok: false, status: 401, error: 'Missing Authorization bearer token' };
  }

  const fallbackUserId = request.headers.get('x-user-id');
  if (!fallbackUserId) {
    return { ok: false, status: 401, error: 'Missing user identity' };
  }
  return { ok: true, userId: fallbackUserId };
}

function readBearerToken(request: Request): string | null {
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  if (!authHeader) return null;
  const [scheme, token] = authHeader.split(' ');
  if (!scheme || scheme.toLowerCase() !== 'bearer') return null;
  const normalized = (token || '').trim();
  return normalized || null;
}

async function verifyCloudflareAccessJwt(request: Request, env: Env): Promise<AuthResult> {
  const token = request.headers.get('cf-access-jwt-assertion');
  const accessEmailHeader = request.headers.get('cf-access-authenticated-user-email');

  if (!token) {
    return { ok: false, status: 401, error: 'Missing Cloudflare Access JWT assertion' };
  }
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUDIENCE) {
    return { ok: false, status: 500, error: 'Missing Access verification configuration' };
  }

  try {
    const certsUrl = `https://${env.ACCESS_TEAM_DOMAIN}${ACCESS_CERTS_PATH}`;
    const jwks = getJwksResolver(certsUrl);
    const verifyOptions: Parameters<typeof jwtVerify>[2] = {
      audience: env.ACCESS_AUDIENCE,
    };
    if (env.ACCESS_ISSUER) verifyOptions.issuer = env.ACCESS_ISSUER;

    const { payload } = await jwtVerify(token, jwks, verifyOptions);

    const payloadEmail = typeof payload.email === 'string' ? payload.email.toLowerCase() : null;
    const headerEmail = accessEmailHeader ? accessEmailHeader.toLowerCase() : null;

    if (headerEmail && payloadEmail && headerEmail !== payloadEmail) {
      return { ok: false, status: 401, error: 'Access identity mismatch' };
    }

    const userId =
      payloadEmail ||
      headerEmail ||
      (typeof payload.sub === 'string' ? payload.sub.toLowerCase() : null);

    if (!userId) {
      return { ok: false, status: 401, error: 'Unable to resolve Access identity' };
    }

    return { ok: true, userId };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid Access token';
    console.error('access_jwt_verification_failed', { message });
    return { ok: false, status: 401, error: 'Invalid Cloudflare Access token' };
  }
}

async function verifyClerkJwt(request: Request, env: Env): Promise<AuthResult> {
  const token = readBearerToken(request);
  if (!token) {
    return { ok: false, status: 401, error: 'Missing Authorization bearer token' };
  }

  const configuredIssuer = env.CLERK_ISSUER?.trim() || '';
  const normalizedIssuer = configuredIssuer ? configuredIssuer.replace(/\/+$/, '') : '';
  const jwksUrl =
    env.CLERK_JWKS_URL ||
    (normalizedIssuer ? `${normalizedIssuer}/.well-known/jwks.json` : '');
  if (!jwksUrl) {
    return { ok: false, status: 500, error: 'Missing Clerk verification configuration' };
  }

  try {
    const jwks = getJwksResolver(jwksUrl);
    type JwtVerifyOptions = NonNullable<Parameters<typeof jwtVerify>[2]>;

    const issuerCandidates = Array.from(
      new Set(
        [configuredIssuer, normalizedIssuer, normalizedIssuer ? `${normalizedIssuer}/` : '']
          .map((value) => value.trim())
          .filter(Boolean)
      )
    );
    const audience = env.CLERK_AUDIENCE?.trim() || '';

    const strategies: Array<{ label: string; options: JwtVerifyOptions }> = [];
    const seenStrategies = new Set<string>();
    const pushStrategy = (label: string, options: JwtVerifyOptions) => {
      const key = `${options.issuer || ''}|${options.audience || ''}`;
      if (seenStrategies.has(key)) return;
      seenStrategies.add(key);
      strategies.push({ label, options });
    };

    if (audience && issuerCandidates.length > 0) {
      pushStrategy('issuer_and_audience', { issuer: issuerCandidates[0], audience });
      for (const issuer of issuerCandidates.slice(1)) {
        pushStrategy('issuer_and_audience_normalized', { issuer, audience });
      }
    }
    for (const issuer of issuerCandidates) {
      pushStrategy('issuer_only', { issuer });
    }
    if (audience) {
      pushStrategy('audience_only', { audience });
    }
    pushStrategy('signature_only', {});

    let payload: Awaited<ReturnType<typeof jwtVerify>>['payload'] | null = null;
    let strategyUsed: string | null = null;
    const strategyFailures: string[] = [];

    for (const strategy of strategies) {
      try {
        ({ payload } = await jwtVerify(token, jwks, strategy.options));
        strategyUsed = strategy.label;
        break;
      } catch (strategyError) {
        const reason = strategyError instanceof Error ? strategyError.message : String(strategyError);
        strategyFailures.push(`${strategy.label}: ${reason}`);
      }
    }

    if (!strategyUsed || !payload) {
      throw new Error(strategyFailures.join(' | '));
    }

    if (strategyUsed !== 'issuer_and_audience' && strategyUsed !== 'issuer_only') {
      console.warn('clerk_jwt_verified_with_relaxed_constraints', {
        strategy: strategyUsed,
        expectedIssuer: configuredIssuer || null,
        expectedAudience: audience || null,
      });
    } else if (strategyUsed === 'issuer_only' && audience) {
      console.warn('clerk_jwt_verified_without_audience', {
        issuer: configuredIssuer || null,
        expectedAudience: audience,
      });
    }

    const subject = typeof payload.sub === 'string' ? payload.sub.trim() : '';
    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    const userId = (email || subject).trim();
    if (!userId) {
      return { ok: false, status: 401, error: 'Unable to resolve Clerk identity' };
    }

    return { ok: true, userId: userId.toLowerCase() };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid Clerk token';
    console.error('clerk_jwt_verification_failed', { message });
    return { ok: false, status: 401, error: 'Invalid Clerk bearer token' };
  }
}

function getJwksResolver(certsUrl: string) {
  let resolver = jwksCache.get(certsUrl);
  if (!resolver) {
    resolver = createRemoteJWKSet(new URL(certsUrl));
    jwksCache.set(certsUrl, resolver);
  }
  return resolver;
}

async function handleCreateShareLink(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{
    taskId?: string;
    deliverableId?: string;
    module?: string;
    requireEmail?: boolean;
    verifyEmail?: boolean;
    watermark?: boolean;
    downloadable?: boolean;
    expiresAt?: string;
  }>(request);

  if (!body.taskId || !body.module) {
    return json(request, env, { error: 'taskId and module are required' }, 400);
  }
  const validModules = ['presentation', 'prd', 'growth', 'operate'];
  if (!validModules.includes(body.module)) {
    return json(request, env, { error: `module must be one of: ${validModules.join(', ')}` }, 400);
  }

  const id = `sl_${crypto.randomUUID().slice(0, 12)}`;
  const token = generateShareToken();
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO share_links (id, task_id, deliverable_id, token, module, require_email, verify_email, watermark, downloadable, expires_at, created_by_user_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      body.taskId,
      body.deliverableId || null,
      token,
      body.module,
      body.requireEmail ? 1 : 0,
      body.verifyEmail ? 1 : 0,
      body.watermark ? 1 : 0,
      body.downloadable === false ? 0 : 1,
      body.expiresAt || null,
      requestContext.userId,
      now
    )
    .run();

  return json(request, env, { id, token, shareUrl: `/s/${token}` }, 201);
}

async function handleShareLinkAnalytics(
  request: Request,
  token: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const link = await env.DB.prepare('SELECT * FROM share_links WHERE token = ?').bind(token).first<ShareLinkRow>();
  if (!link) {
    return json(request, env, { error: 'Share link not found' }, 404);
  }
  if (link.created_by_user_id !== requestContext.userId) {
    return json(request, env, { error: 'Forbidden' }, 403);
  }

  const views = await env.DB.prepare(
    'SELECT * FROM share_views WHERE share_id = ? ORDER BY started_at DESC LIMIT 100'
  )
    .bind(link.id)
    .all();
  const viewRows = views.results || [];

  const totalViews = viewRows.length;
  const uniqueViewerSet = new Set(viewRows.map((v: Record<string, unknown>) => v.viewer_hash as string));
  const uniqueViewers = uniqueViewerSet.size;
  const completionValues = viewRows
    .filter((v: Record<string, unknown>) => v.completion_pct != null)
    .map((v: Record<string, unknown>) => v.completion_pct as number);
  const avgCompletion =
    completionValues.length > 0
      ? Math.round(completionValues.reduce((a: number, b: number) => a + b, 0) / completionValues.length)
      : 0;
  const forwardedCount = viewRows.filter((v: Record<string, unknown>) => v.is_forwarded === 1).length;

  const sectionEvents = await env.DB.prepare(
    `SELECT se.section_index, se.dwell_ms
     FROM share_section_events se
     JOIN share_views sv ON se.view_id = sv.id
     WHERE sv.share_id = ?`
  )
    .bind(link.id)
    .all();
  const sectionRows = sectionEvents.results || [];

  const dwellBySection: Record<number, number[]> = {};
  for (const row of sectionRows) {
    const r = row as Record<string, unknown>;
    const idx = r.section_index as number;
    if (!dwellBySection[idx]) dwellBySection[idx] = [];
    dwellBySection[idx].push(r.dwell_ms as number);
  }
  const sectionDwell = Object.entries(dwellBySection).map(([idx, times]) => ({
    sectionIndex: Number(idx),
    avgDwellMs: Math.round(times.reduce((a, b) => a + b, 0) / times.length),
    viewCount: times.length,
  })).sort((a, b) => a.sectionIndex - b.sectionIndex);

  return json(request, env, {
    token,
    totalViews,
    uniqueViewers,
    avgCompletion,
    forwardedCount,
    sectionDwell,
    views: viewRows,
  });
}

async function handleShareLinkEvents(
  request: Request,
  token: string,
  env: Env
): Promise<Response> {
  const link = await env.DB.prepare('SELECT * FROM share_links WHERE token = ?').bind(token).first<ShareLinkRow>();
  if (!link) {
    return json(request, env, { error: 'Share link not found' }, 404);
  }
  if (isExpired(link.expires_at)) {
    return json(request, env, { error: 'Share link has expired' }, 410);
  }

  const body = await readJsonBody<{
    type?: string;
    email?: string;
    ip?: string;
    userAgent?: string;
    viewId?: string;
    completionPct?: number;
    sectionIndex?: number;
    dwellMs?: number;
    eventType?: string;
  }>(request);

  if (!body.type) {
    return json(request, env, { error: 'type is required' }, 400);
  }

  if (body.type === 'view_start') {
    const viewerInput = body.email || `${body.ip || 'unknown'}:${body.userAgent || 'unknown'}`;
    const viewerHash = await hashViewer(viewerInput);
    const viewId = `sv_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();

    // Detect forwarding: check if there's an existing view and whether this is a different viewer within 5 minutes
    const firstView = await env.DB.prepare(
      'SELECT viewer_hash, started_at FROM share_views WHERE share_id = ? ORDER BY started_at ASC LIMIT 1'
    )
      .bind(link.id)
      .first<{ viewer_hash: string; started_at: string }>();

    let isForwarded = 0;
    if (firstView) {
      const timeSince = new Date(now).getTime() - new Date(firstView.started_at).getTime();
      if (detectForwarded(viewerHash, firstView.viewer_hash, timeSince)) {
        isForwarded = 1;
      }
    }

    await env.DB.prepare(
      `INSERT INTO share_views (id, share_id, viewer_hash, viewer_email, started_at, is_forwarded)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
      .bind(viewId, link.id, viewerHash, body.email || null, now, isForwarded)
      .run();

    return json(request, env, { viewId, isForwarded: isForwarded === 1 }, 201);
  }

  if (body.type === 'view_complete') {
    if (!body.viewId) {
      return json(request, env, { error: 'viewId is required for view_complete' }, 400);
    }
    const now = new Date().toISOString();
    const pct = typeof body.completionPct === 'number' ? Math.min(100, Math.max(0, body.completionPct)) : 100;

    await env.DB.prepare(
      'UPDATE share_views SET completed_at = ?, completion_pct = ? WHERE id = ? AND share_id = ?'
    )
      .bind(now, pct, body.viewId, link.id)
      .run();

    return json(request, env, { ok: true });
  }

  if (body.type === 'section_event') {
    if (!body.viewId || body.sectionIndex == null || body.dwellMs == null) {
      return json(request, env, { error: 'viewId, sectionIndex, and dwellMs are required for section_event' }, 400);
    }
    const eventId = `se_${crypto.randomUUID().slice(0, 12)}`;
    const eventType = body.eventType || 'dwell';

    await env.DB.prepare(
      `INSERT INTO share_section_events (id, view_id, section_index, dwell_ms, event_type)
       VALUES (?, ?, ?, ?, ?)`
    )
      .bind(eventId, body.viewId, body.sectionIndex, body.dwellMs, eventType)
      .run();

    return json(request, env, { eventId }, 201);
  }

  return json(request, env, { error: `Unknown event type: ${body.type}` }, 400);
}

// ── Image / Logo generation via Gemini (Design Director Middleware) ──
const GEMINI_MODEL = 'gemini-3-pro-image-preview';
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const IMAGE_PROMPT_MAX_LEN = 2000;
const IMAGE_RATE_LIMIT = new Map<string, number>();
const IMAGE_RATE_LIMIT_MS = 3000;

// ── Video generation via Google Veo ──────────────────────────────────────
const VEO_MODEL = 'veo-2.0-generate-001';
const VIDEO_PROMPT_MAX_LEN = 2000;
const VIDEO_RATE_LIMIT = new Map<string, number>();
const VIDEO_RATE_LIMIT_MS = 10_000; // 1 request per 10 seconds (stricter than image due to cost)
const VIDEO_POLL_INTERVAL_MS = 5_000;
const VIDEO_POLL_TIMEOUT_MS = 120_000;

interface DesignPhilosophy {
  id: string;
  name: string;
  rules: string;
}

const DESIGN_PHILOSOPHIES: DesignPhilosophy[] = [
  {
    id: 'bauhaus',
    name: 'Bauhaus Minimalism',
    rules: 'Focus on primary colors, stark geometric primitives (circles, triangles, rectangles), and functional minimalism. No gradients.',
  },
  {
    id: 'swiss',
    name: 'Swiss / International Typographic Style',
    rules: 'Strictly grid-based, highly asymmetrical, utilizing mathematical precision, striking use of negative space, and bold solid shapes.',
  },
  {
    id: 'wabi_sabi',
    name: 'Wabi-Sabi Organic Abstract',
    rules: 'Embrace asymmetry, fluid organic lines, imperfect natural forms, muted earth tones, and minimalist Zen philosophy.',
  },
  {
    id: 'brutalist',
    name: 'Brutalist / Anti-Design',
    rules: 'Raw, structural, unapologetic. High contrast, heavy monolithic shapes, utilitarian feel, ignoring traditional whitespace rules.',
  },
  {
    id: 'sacred_geometry',
    name: 'Sacred Geometry & Golden Ratio',
    rules: 'Constructed entirely using the Fibonacci sequence, overlapping perfectly proportional circles, esoteric, hypnotic, and perfectly balanced.',
  },
  {
    id: 'paul_rand',
    name: 'Paul Rand Corporate Modernism',
    rules: 'Clever visual puns, extreme distillation of the subject matter into the simplest possible 2D flat shape, witty use of negative space to reveal a secondary image.',
  },
];

function buildEnhancedPrompt(userPrompt: string, philosophy: DesignPhilosophy, brandName?: string): string {
  let prompt = `Create a professional vector-graphic logo for the concept: "${userPrompt}". `;
  prompt += `Design Philosophy to strictly follow: ${philosophy.rules} `;
  prompt += `Execution Rules: Flat colors only, no 3D rendering, no drop shadows. Background must be solid pure white. `;
  prompt += `The design should be abstract, prioritizing negative space, optical illusions, or geometric distillation. `;
  prompt += `It must look like a multi-million dollar tech or boutique agency rebrand.`;
  if (brandName) {
    prompt += ` Integrate the text '${brandName}' seamlessly into the layout using clean, modern typography that matches the design philosophy.`;
  }
  return prompt;
}

async function handleImageGenerate(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  console.log('handleImageGenerate_entry', { userId: requestContext.userId });

  if (!env.GEMINI_API_KEY) {
    return json(request, env, { error: 'Image generation is not configured' }, 503);
  }

  const body = await readJsonBody<{
    prompt: string;
    brandName?: string;
    philosophyId?: string;
    referenceImageBase64?: string;
    aspectRatio?: string;
    imageSize?: string;
  }>(request);

  if (!body.prompt || typeof body.prompt !== 'string') {
    return json(request, env, { error: 'prompt is required' }, 400);
  }
  if (body.prompt.length > IMAGE_PROMPT_MAX_LEN) {
    return json(request, env, { error: `Prompt must be under ${IMAGE_PROMPT_MAX_LEN} characters` }, 400);
  }

  // Validate imageSize — only uppercase values accepted; default '1K'
  const ALLOWED_IMAGE_SIZES = ['1K', '2K', '4K'] as const;
  type AllowedImageSize = typeof ALLOWED_IMAGE_SIZES[number];
  let validatedImageSize: AllowedImageSize = '1K';
  if (body.imageSize !== undefined) {
    if (!(ALLOWED_IMAGE_SIZES as readonly string[]).includes(body.imageSize)) {
      return json(request, env, { error: `imageSize must be one of: ${ALLOWED_IMAGE_SIZES.join(', ')}` }, 400);
    }
    validatedImageSize = body.imageSize as AllowedImageSize;
  }

  // Validate aspectRatio — allow common ratios; default '1:1'
  const ALLOWED_ASPECT_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4'] as const;
  let validatedAspectRatio: string = '1:1';
  if (body.aspectRatio !== undefined) {
    if (!(ALLOWED_ASPECT_RATIOS as readonly string[]).includes(body.aspectRatio)) {
      return json(request, env, { error: `aspectRatio must be one of: ${ALLOWED_ASPECT_RATIOS.join(', ')}` }, 400);
    }
    validatedAspectRatio = body.aspectRatio;
  }

  // Rate limiting
  const lastRequest = IMAGE_RATE_LIMIT.get(requestContext.userId);
  const now = Date.now();
  if (lastRequest && now - lastRequest < IMAGE_RATE_LIMIT_MS) {
    return json(request, env, { error: 'Please wait a few seconds between image requests' }, 429);
  }
  IMAGE_RATE_LIMIT.set(requestContext.userId, now);

  // Select design philosophy — user-chosen or random
  const philosophy = body.philosophyId
    ? DESIGN_PHILOSOPHIES.find((p) => p.id === body.philosophyId) ?? DESIGN_PHILOSOPHIES[Math.floor(Math.random() * DESIGN_PHILOSOPHIES.length)]
    : DESIGN_PHILOSOPHIES[Math.floor(Math.random() * DESIGN_PHILOSOPHIES.length)];

  // Build augmented prompt via Design Director Middleware
  const enhancedPrompt = buildEnhancedPrompt(body.prompt, philosophy, body.brandName);

  // Build Gemini request parts
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  parts.push({ text: enhancedPrompt });
  if (body.referenceImageBase64) {
    parts.push({ inlineData: { mimeType: 'image/png', data: body.referenceImageBase64 } });
  }

  try {
    const geminiUrl = `${GEMINI_API_BASE}/models/${GEMINI_MODEL}:generateContent`;
    const geminiResp = await fetch(geminiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
          imageConfig: { aspectRatio: validatedAspectRatio, imageSize: validatedImageSize },
        },
      }),
    });

    if (!geminiResp.ok) {
      const errText = await geminiResp.text().catch(() => 'Unknown Gemini error');
      console.error('gemini_api_error', { status: geminiResp.status, body: errText.slice(0, 500) });
      // Safety filter or moderation block
      if (geminiResp.status === 400) {
        return json(request, env, { error: 'Prompt was blocked by content filters. Try rephrasing.' }, 400);
      }
      return json(request, env, { error: 'Image generation failed' }, 502);
    }

    const geminiData = (await geminiResp.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            text?: string;
            inlineData?: { mimeType: string; data: string };
          }>;
        };
      }>;
    };

    const candidate = geminiData.candidates?.[0];
    if (!candidate?.content?.parts?.length) {
      return json(request, env, { error: 'No image was generated' }, 502);
    }

    let textResponse = '';
    let imageBase64 = '';
    let imageMimeType = 'image/png';

    for (const part of candidate.content.parts) {
      if (part.text) textResponse += part.text;
      if (part.inlineData) {
        imageBase64 = part.inlineData.data;
        imageMimeType = part.inlineData.mimeType;
      }
    }

    if (!imageBase64) {
      return json(request, env, { error: 'Model returned text but no image', text: textResponse }, 422);
    }

    // Persist generated logo to R2 for history and re-use
    const ext = imageMimeType === 'image/jpeg' ? 'jpg' : 'png';
    const r2Key = `generated-logos/${requestContext.userId}/${Date.now()}.${ext}`;
    try {
      const imageBytes = Uint8Array.from(atob(imageBase64), c => c.charCodeAt(0));
      await env.WORKSPACES.put(r2Key, imageBytes, {
        httpMetadata: { contentType: imageMimeType },
      });
    } catch (r2Err) {
      console.error('logo_r2_persist_failed', { error: r2Err instanceof Error ? r2Err.message : String(r2Err) });
      // Non-critical — still return the image to the user
    }

    console.log('handleImageGenerate_success', {
      userId: requestContext.userId,
      philosophy: philosophy.id,
      imageSizeKb: Math.round(imageBase64.length * 0.75 / 1024),
      r2Key,
    });

    return json(request, env, {
      image: imageBase64,
      mimeType: imageMimeType,
      text: `Concept: ${body.prompt}. Executed in the style of ${philosophy.name}.`,
      philosophy: { id: philosophy.id, name: philosophy.name },
      enhancedPrompt,
      r2Key,
    });
  } catch (err) {
    console.error('handleImageGenerate_crash', {
      error: err instanceof Error ? err.message : String(err),
    });
    return json(request, env, { error: 'Image generation failed unexpectedly' }, 500);
  }
}

// ── Video generation via Google Veo ───────────────────────────────────────
// Assumptions:
// - Veo API uses the same GEMINI_API_KEY as image generation.
// - The predictLongRunning endpoint returns an operation name for polling.
// - The API shape below is based on available documentation and may need
//   adjustment once tested against the live Veo API.
async function handleVideoGenerate(
  request: Request,
  env: Env,
  requestContext: RequestContext,
  taskId?: string
): Promise<Response> {
  console.log('handleVideoGenerate_entry', { userId: requestContext.userId, taskId });

  if (!env.GEMINI_API_KEY) {
    return json(request, env, { error: 'Video generation is not configured' }, 503);
  }

  const body = await readJsonBody<{
    prompt: string;
    aspectRatio?: string;
    duration?: number;
  }>(request);

  // Validate prompt
  if (!body.prompt || typeof body.prompt !== 'string') {
    return json(request, env, { error: 'prompt is required' }, 400);
  }
  if (body.prompt.length > VIDEO_PROMPT_MAX_LEN) {
    return json(request, env, { error: `Prompt must be under ${VIDEO_PROMPT_MAX_LEN} characters` }, 400);
  }

  // Validate aspectRatio
  const ALLOWED_VIDEO_RATIOS = ['9:16', '16:9', '1:1'] as const;
  type AllowedVideoRatio = typeof ALLOWED_VIDEO_RATIOS[number];
  let validatedAspectRatio: AllowedVideoRatio = '16:9';
  if (body.aspectRatio !== undefined) {
    if (!(ALLOWED_VIDEO_RATIOS as readonly string[]).includes(body.aspectRatio)) {
      return json(request, env, { error: `aspectRatio must be one of: ${ALLOWED_VIDEO_RATIOS.join(', ')}` }, 400);
    }
    validatedAspectRatio = body.aspectRatio as AllowedVideoRatio;
  }

  // Validate duration
  const ALLOWED_DURATIONS = [5, 10] as const;
  let validatedDuration: 5 | 10 = 5;
  if (body.duration !== undefined) {
    if (!ALLOWED_DURATIONS.includes(body.duration as 5 | 10)) {
      return json(request, env, { error: 'duration must be 5 or 10' }, 400);
    }
    validatedDuration = body.duration as 5 | 10;
  }

  // Rate limiting — stricter than image (1 req per 10s)
  const lastRequest = VIDEO_RATE_LIMIT.get(requestContext.userId);
  const now = Date.now();
  if (lastRequest && now - lastRequest < VIDEO_RATE_LIMIT_MS) {
    return json(request, env, { error: 'Please wait a few seconds between video requests' }, 429);
  }
  VIDEO_RATE_LIMIT.set(requestContext.userId, now);

  const apiKey = env.GEMINI_API_KEY;
  const resolvedTaskId = taskId || crypto.randomUUID();

  try {
    // Step 1: Start the long-running video generation operation
    const veoUrl = `${GEMINI_API_BASE}/models/${VEO_MODEL}:predictLongRunning?key=${apiKey}`;
    const veoResp = await fetch(veoUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instances: [{ prompt: body.prompt }],
        parameters: {
          aspectRatio: validatedAspectRatio,
          durationSeconds: validatedDuration,
          personGeneration: 'dont_allow',
          sampleCount: 1,
        },
      }),
    });

    if (!veoResp.ok) {
      const errText = await veoResp.text().catch(() => 'Unknown Veo error');
      console.error('veo_api_error', { status: veoResp.status, body: errText.slice(0, 500) });
      if (veoResp.status === 400) {
        return json(request, env, { error: 'Prompt was blocked by content filters. Try rephrasing.' }, 400);
      }
      return json(request, env, { error: 'Video generation failed' }, 502);
    }

    const operationData = (await veoResp.json()) as { name?: string };
    if (!operationData.name) {
      console.error('veo_no_operation_name', { response: JSON.stringify(operationData).slice(0, 500) });
      return json(request, env, { error: 'Video generation failed — no operation returned' }, 502);
    }

    // Step 2: Poll the operation until done or timeout
    const pollStart = Date.now();
    interface VeoPollResult {
      done?: boolean;
      response?: {
        generatedSamples?: Array<{ video?: { uri?: string } }>;
      };
      error?: { message?: string };
    }
    let pollResult: VeoPollResult | null = null;

    while (Date.now() - pollStart < VIDEO_POLL_TIMEOUT_MS) {
      await new Promise((resolve) => setTimeout(resolve, VIDEO_POLL_INTERVAL_MS));

      const pollUrl = `${GEMINI_API_BASE}/${operationData.name}?key=${apiKey}`;
      const pollResp = await fetch(pollUrl);
      if (!pollResp.ok) {
        console.error('veo_poll_error', { status: pollResp.status });
        continue; // Retry polling on transient errors
      }

      pollResult = (await pollResp.json()) as VeoPollResult;
      if (pollResult?.done) break;
    }

    if (!pollResult?.done) {
      console.error('veo_poll_timeout', { operationName: operationData.name, elapsed: Date.now() - pollStart });
      return json(request, env, { error: 'Video generation timed out — try a simpler prompt' }, 504);
    }

    if (pollResult.error) {
      console.error('veo_operation_error', { error: pollResult.error.message });
      return json(request, env, { error: 'Video generation failed' }, 502);
    }

    // Step 3: Fetch the generated video bytes
    const videoUri = pollResult.response?.generatedSamples?.[0]?.video?.uri;
    if (!videoUri) {
      console.error('veo_no_video_uri', { response: JSON.stringify(pollResult.response).slice(0, 500) });
      return json(request, env, { error: 'No video was generated' }, 502);
    }

    const videoResp = await fetch(videoUri);
    if (!videoResp.ok) {
      console.error('veo_video_fetch_failed', { status: videoResp.status, uri: videoUri.slice(0, 200) });
      return json(request, env, { error: 'Failed to retrieve generated video' }, 502);
    }

    const videoBytes = await videoResp.arrayBuffer();

    // Step 4: Store in R2
    const timestamp = Date.now();
    const r2Key = `deliverables/${resolvedTaskId}/video-v${timestamp}.mp4`;
    try {
      await env.WORKSPACES.put(r2Key, videoBytes, {
        httpMetadata: { contentType: 'video/mp4' },
      });
    } catch (r2Err) {
      console.error('video_r2_persist_failed', { error: r2Err instanceof Error ? r2Err.message : String(r2Err) });
      // Non-critical — still return success if we have the video
    }

    console.log('handleVideoGenerate_success', {
      userId: requestContext.userId,
      taskId: resolvedTaskId,
      duration: validatedDuration,
      aspectRatio: validatedAspectRatio,
      sizeKb: Math.round(videoBytes.byteLength / 1024),
      r2Key,
    });

    return json(request, env, {
      success: true,
      videoUrl: `/${r2Key}`,
      duration: validatedDuration,
      aspectRatio: validatedAspectRatio,
    });
  } catch (err) {
    console.error('handleVideoGenerate_crash', {
      error: err instanceof Error ? err.message : String(err),
    });
    return json(request, env, { error: 'Video generation failed unexpectedly' }, 500);
  }
}

// Note: Legacy getPlan() removed — all plan checks now go through getBillingAccess()
// which supports internal bypass and admin override.

// withCors, json, readJsonBody, API_BASE_FROM_REQUEST, resolveAnalyticsWindow
// extracted to ./utils/response.ts

// Crypto helpers (encryptSecret, decryptSecret, importSecretsKey, bytesToBase64, base64ToBytes)
// extracted to ./crypto/secrets.ts

// resolveTaskAccess, hasTaskRole, requireTaskAccessRole — moved to ./utils/access.ts

// PreviewAccessRecord, requirePreviewAccessRole — moved to ./routes/previews.ts

async function isTaskAgentIdentity(env: Env, taskId: string, agentId: string): Promise<boolean> {
  const normalized = agentId.trim();
  if (!normalized) return false;
  const builtins = new Set(['coordinator', 'founder', 'system', 'human']);
  if (builtins.has(normalized.toLowerCase())) return true;
  const row = await env.DB.prepare('SELECT id FROM task_agents WHERE task_id = ? AND id = ? LIMIT 1')
    .bind(taskId, normalized)
    .first()
    .catch(() => null);
  return Boolean(row);
}

type TaskGraphNodeRecord = {
  nodeId: string;
  label: string;
  assignedAgent: string;
  objective: string;
  successCriteria: string;
  iterationBudget: number;
  dependencies: string[];
  metadata: Record<string, unknown>;
};

type CapabilityGraphNodeRecord = {
  nodeKey: string;
  action: string;
  description: string;
  dependencies: string[];
  evaluatorPolicy: Record<string, unknown>;
  runtimePolicyRef?: string;
  metadata: Record<string, unknown>;
};

function inferCapabilityActionFromTaskAgent(assignedAgent: string): string {
  const normalized = assignedAgent.trim().toLowerCase();
  if (normalized.includes('research')) return 'deep_research';
  if (normalized.includes('strategy')) return 'analyze';
  if (normalized.includes('growth')) return 'growth_experiment';
  if (normalized.includes('design') || normalized.includes('frontend')) return 'build_frontend';
  if (normalized.includes('presentation')) return 'build_presentation';
  if (normalized.includes('mobile')) return 'mobile_release';
  if (normalized.includes('backend') || normalized.includes('builder')) return 'backend_implementation';
  if (normalized.includes('ops') || normalized.includes('operation')) return 'write_file';
  return 'generate';
}

function defaultEvaluatorPolicyForAction(action: string): Record<string, unknown> {
  const normalized = action.trim().toLowerCase();
  if (normalized === 'build_frontend') {
    return {
      evaluators: ['functional_preview_smoke', 'layout_integrity', 'readability'],
      minScore: 0.78,
      maxRetries: 2,
    };
  }
  if (normalized === 'build_presentation') {
    return {
      evaluators: ['readability', 'brand_consistency'],
      minScore: 0.76,
      maxRetries: 2,
    };
  }
  if (normalized === 'growth_experiment' || normalized === 'analyze') {
    return {
      evaluators: ['objective_alignment', 'evidence_quality'],
      minScore: 0.74,
      maxRetries: 3,
    };
  }
  if (normalized === 'backend_implementation') {
    return {
      evaluators: ['contract_completeness', 'reliability_risk'],
      minScore: 0.75,
      maxRetries: 2,
    };
  }
  return {
    evaluators: ['readability'],
    minScore: 0.72,
    maxRetries: 2,
  };
}

function normalizeCapabilityGraphNode(
  node: {
    nodeKey?: string;
    action?: string;
    description?: string;
    dependencies?: string[];
    evaluatorPolicy?: Record<string, unknown>;
    runtimePolicyRef?: string;
    metadata?: Record<string, unknown>;
  },
  index: number
): CapabilityGraphNodeRecord | null {
  const nodeKey = String(node.nodeKey || `node_${index + 1}`)
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  if (!nodeKey) return null;

  const action = String(node.action || 'generate')
    .trim()
    .toLowerCase()
    .slice(0, 80);
  const description = String(node.description || `Execute capability node ${index + 1}`)
    .trim()
    .slice(0, 500);

  const dependencies = Array.isArray(node.dependencies)
    ? node.dependencies
        .map((dependency) =>
          String(dependency)
            .toLowerCase()
            .replace(/[^a-z0-9_]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 64)
        )
        .filter(Boolean)
    : [];

  const evaluatorPolicy = sanitizePolicyObject(node.evaluatorPolicy, defaultEvaluatorPolicyForAction(action));
  const runtimePolicyRef = node.runtimePolicyRef ? String(node.runtimePolicyRef).slice(0, 120) : undefined;

  return {
    nodeKey,
    action: action || 'generate',
    description: description || nodeKey,
    dependencies: Array.from(new Set(dependencies)),
    evaluatorPolicy,
    runtimePolicyRef,
    metadata: (node.metadata || {}) as Record<string, unknown>,
  };
}

function validateCapabilityGraphNodes(nodes: CapabilityGraphNodeRecord[]): { valid: boolean; error?: string } {
  if (nodes.length === 0) return { valid: false, error: 'Capability graph requires at least one node.' };

  const idSet = new Set<string>();
  for (const node of nodes) {
    if (idSet.has(node.nodeKey)) return { valid: false, error: `Duplicate nodeKey: ${node.nodeKey}` };
    idSet.add(node.nodeKey);
  }

  const adjacency = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const node of nodes) {
    adjacency.set(node.nodeKey, []);
    inDegree.set(node.nodeKey, 0);
  }
  for (const node of nodes) {
    for (const dependency of node.dependencies) {
      if (!idSet.has(dependency)) {
        return { valid: false, error: `Unknown dependency "${dependency}" for node "${node.nodeKey}"` };
      }
      adjacency.get(dependency)?.push(node.nodeKey);
      inDegree.set(node.nodeKey, (inDegree.get(node.nodeKey) || 0) + 1);
    }
  }

  const queue = [...nodes.map((node) => node.nodeKey).filter((id) => (inDegree.get(id) || 0) === 0)];
  let visited = 0;
  while (queue.length > 0) {
    const current = queue.shift()!;
    visited += 1;
    for (const neighbor of adjacency.get(current) || []) {
      const nextInDegree = (inDegree.get(neighbor) || 0) - 1;
      inDegree.set(neighbor, nextInDegree);
      if (nextInDegree === 0) queue.push(neighbor);
    }
  }
  if (visited !== nodes.length) return { valid: false, error: 'Capability graph contains a dependency cycle.' };
  return { valid: true };
}

function sanitizePolicyObject(
  value: Record<string, unknown> | undefined,
  fallback: Record<string, unknown>
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...fallback };
  return { ...fallback, ...value };
}

function deterministicHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function buildDefaultTaskGraphNodes(
  instruction: string,
  title: string,
  objective: Record<string, unknown>
): TaskGraphNodeRecord[] {
  const metric =
    typeof objective.metric === 'string' && objective.metric.trim()
      ? objective.metric.trim()
      : 'primary outcome metric';
  const target = Number(objective.targetValue);
  const targetLabel = Number.isFinite(target) ? `Reach >= ${target}` : 'Reach success criteria';

  return [
    {
      nodeId: 'research_baseline',
      label: 'Research Baseline',
      assignedAgent: 'research',
      objective: `Map constraints, competitor context, and current baseline for: ${title}.`,
      successCriteria: 'Evidence-backed baseline report with contradictions called out.',
      iterationBudget: 3,
      dependencies: [],
      metadata: { workstream: 'discovery', source: 'default_decomposition' },
    },
    {
      nodeId: 'strategy_plan',
      label: 'Strategy & Plan',
      assignedAgent: 'strategy',
      objective: `Convert instruction into measurable DAG execution plan. Instruction: ${instruction.slice(0, 260)}.`,
      successCriteria: 'Dependency-valid plan with machine-checkable success criteria.',
      iterationBudget: 3,
      dependencies: ['research_baseline'],
      metadata: { workstream: 'planning', source: 'default_decomposition' },
    },
    {
      nodeId: 'build_execution',
      label: 'Build Execution',
      assignedAgent: 'builder',
      objective: `Deliver implementation increments directly tied to ${metric}.`,
      successCriteria: 'Shippable increment passes automated checks and emits artifacts.',
      iterationBudget: 4,
      dependencies: ['strategy_plan'],
      metadata: { workstream: 'execution', source: 'default_decomposition' },
    },
    {
      nodeId: 'growth_optimization',
      label: 'Growth Optimization',
      assignedAgent: 'growth',
      objective: `Run optimization loops against ${metric}.`,
      successCriteria: `${targetLabel}; iteration summary recorded each cycle.`,
      iterationBudget: 4,
      dependencies: ['strategy_plan'],
      metadata: { workstream: 'optimization', source: 'default_decomposition' },
    },
    {
      nodeId: 'quality_delivery',
      label: 'Quality & Delivery',
      assignedAgent: 'operations',
      objective: 'Validate quality gate, compile deliverables, and prepare handoff.',
      successCriteria: 'Release checklist complete with evidence links and no blocker severity issues.',
      iterationBudget: 2,
      dependencies: ['build_execution', 'growth_optimization'],
      metadata: { workstream: 'delivery', source: 'default_decomposition' },
    },
  ];
}

function normalizeTaskGraphNode(
  node: {
    nodeId?: string;
    label?: string;
    assignedAgent?: string;
    objective?: string;
    successCriteria?: string;
    iterationBudget?: number;
    dependencies?: string[];
    metadata?: Record<string, unknown>;
  },
  index: number
): TaskGraphNodeRecord | null {
  const nodeId = String(node.nodeId || `node_${index + 1}`)
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  if (!nodeId) return null;

  const label = String(node.label || nodeId.replace(/_/g, ' '))
    .trim()
    .slice(0, 120);
  const assignedAgent = String(node.assignedAgent || 'builder')
    .trim()
    .toLowerCase()
    .slice(0, 60);
  const objective = String(node.objective || label).trim().slice(0, 400);
  const successCriteria = String(node.successCriteria || 'Complete task node successfully.').trim().slice(0, 320);
  const iterationBudget = Number.isFinite(Number(node.iterationBudget))
    ? Math.min(Math.max(Math.round(Number(node.iterationBudget)), 1), 12)
    : 3;
  const dependencies = Array.isArray(node.dependencies)
    ? node.dependencies
        .map((dependency) =>
          String(dependency)
            .toLowerCase()
            .replace(/[^a-z0-9_]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 64)
        )
        .filter(Boolean)
    : [];

  return {
    nodeId,
    label: label || nodeId,
    assignedAgent: assignedAgent || 'builder',
    objective: objective || label || nodeId,
    successCriteria: successCriteria || 'Complete task node successfully.',
    iterationBudget,
    dependencies: Array.from(new Set(dependencies)),
    metadata: node.metadata || {},
  };
}

function validateTaskGraph(nodes: TaskGraphNodeRecord[]): { valid: boolean; error?: string } {
  if (nodes.length === 0) return { valid: false, error: 'Task graph requires at least one node.' };
  const idSet = new Set<string>();
  for (const node of nodes) {
    if (idSet.has(node.nodeId)) return { valid: false, error: `Duplicate nodeId: ${node.nodeId}` };
    idSet.add(node.nodeId);
  }

  const adjacency = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const node of nodes) {
    adjacency.set(node.nodeId, []);
    inDegree.set(node.nodeId, 0);
  }
  for (const node of nodes) {
    for (const dependency of node.dependencies) {
      if (!idSet.has(dependency)) {
        return { valid: false, error: `Unknown dependency "${dependency}" for node "${node.nodeId}"` };
      }
      adjacency.get(dependency)?.push(node.nodeId);
      inDegree.set(node.nodeId, (inDegree.get(node.nodeId) || 0) + 1);
    }
  }

  const queue = [...nodes.map((node) => node.nodeId).filter((id) => (inDegree.get(id) || 0) === 0)];
  let visited = 0;
  while (queue.length > 0) {
    const current = queue.shift()!;
    visited += 1;
    for (const neighbor of adjacency.get(current) || []) {
      const nextInDegree = (inDegree.get(neighbor) || 0) - 1;
      inDegree.set(neighbor, nextInDegree);
      if (nextInDegree === 0) queue.push(neighbor);
    }
  }

  if (visited !== nodes.length) return { valid: false, error: 'Task graph contains a dependency cycle.' };
  return { valid: true };
}

// parseJson — moved to ./utils/response.ts

// logMetric, logSandboxEvent, logSecretAuditEvent — imported from ./observability/metrics

// ============================================================
// M9.2 — Automation Agent handlers
// Background job agents stored in {taskId}/_runtime.json in R2.
// Each agent = a scheduled job with steps (llm, email, db_query, etc).
//
// Assumptions:
// - _runtime.json is stored at `{taskId}/_runtime.json` (using taskId as r2Prefix).
// - APP_RUNTIME binding may not exist in all environments; we gracefully skip DO calls.
// - Job config is generated by Claude; we return it raw for the frontend to preview/save.
// - ANTHROPIC_API_KEY must be set for agent preview/create to work.
// ============================================================

interface AutomationAgentStep {
  type: string;
  model?: string;
  prompt?: string;
  output?: string;
  to?: string;
  subject?: string;
  body?: string;
  [key: string]: unknown;
}

interface AutomationAgentJob {
  id: string;
  label: string;
  schedule: string;
  enabled: boolean;
  disabled?: boolean;
  steps: AutomationAgentStep[];
}

interface RuntimeJson {
  version?: number;
  appId?: string;
  jobs?: AutomationAgentJob[];
  [key: string]: unknown;
}

async function loadRuntimeJson(env: Env, taskId: string): Promise<RuntimeJson> {
  try {
    const obj = await env.WORKSPACES.get(`${taskId}/_runtime.json`);
    if (!obj) return { jobs: [] };
    return await obj.json<RuntimeJson>();
  } catch {
    return { jobs: [] };
  }
}

async function saveRuntimeJson(env: Env, taskId: string, runtime: RuntimeJson): Promise<void> {
  await env.WORKSPACES.put(
    `${taskId}/_runtime.json`,
    JSON.stringify(runtime),
    { httpMetadata: { contentType: 'application/json' } }
  );
}

const AGENT_CONFIG_PROMPT = `You are an automation expert for AgentBox. Generate a background job config.

Available step types: db_query, db_insert, db_update, llm, email, slack, webhook, external_api.

User request: {description}

Return ONLY valid JSON with this exact schema:
{
  "id": "snake_case_unique_id",
  "label": "Human-readable agent name",
  "schedule": "0 9 * * 1",
  "enabled": true,
  "steps": [
    { "type": "llm", "model": "claude-opus-4-6", "prompt": "...", "output": "summary" },
    { "type": "email", "to": "{{owner_email}}", "subject": "...", "body": "{{summary}}" }
  ]
}

Rules:
- schedule must be a valid cron expression
- Use {{variable_name}} for dynamic values that come from previous step outputs
- Keep steps minimal — 2-4 steps max
- Return ONLY the JSON object, no explanation`;

function cronToPlainEnglish(cron: string): string {
  // Simple patterns for common expressions
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return `On schedule: ${cron}`;
  const [min, hour, , , dow] = parts;
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const h = hour === '*' ? null : parseInt(hour, 10);
  const timeStr = h !== null ? `${h}:${min === '*' ? '00' : min.padStart(2, '0')}am` : null;

  if (dow !== '*') {
    const dayName = days[parseInt(dow, 10)] || `day ${dow}`;
    return timeStr ? `Every ${dayName} at ${timeStr}` : `Every ${dayName}`;
  }
  if (min !== '*' && hour !== '*') {
    return `Every day at ${timeStr}`;
  }
  if (min !== '*' && hour === '*') {
    return `Every hour at minute ${min}`;
  }
  return `On schedule: ${cron}`;
}

async function generateAgentConfig(
  description: string,
  anthropicApiKey: string
): Promise<{ config: AutomationAgentJob; plainEnglish: string }> {
  const prompt = AGENT_CONFIG_PROMPT.replace('{description}', description);
  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': anthropicApiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-opus-4-6',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(`Anthropic API error ${resp.status}: ${text.slice(0, 200)}`);
  }

  const result = await resp.json() as { content?: { text: string }[] };
  const rawText = result.content?.[0]?.text || '{}';

  // Extract JSON from the response (handle markdown code blocks)
  const jsonMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)```/) || rawText.match(/(\{[\s\S]*\})/);
  const jsonStr = jsonMatch ? jsonMatch[1].trim() : rawText.trim();

  let config: AutomationAgentJob;
  try {
    config = JSON.parse(jsonStr) as AutomationAgentJob;
  } catch {
    throw new Error('Failed to parse agent config from AI response');
  }

  // Ensure required fields
  if (!config.id) config.id = `agent_${Date.now()}`;
  if (!config.label) config.label = 'New Agent';
  if (!config.schedule) config.schedule = '0 9 * * *';
  if (!Array.isArray(config.steps)) config.steps = [];
  config.enabled = true;

  const plainEnglish = cronToPlainEnglish(config.schedule);
  return { config, plainEnglish };
}

// GET /api/tasks/:id/automation-agents
async function handleListAutomationAgents(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const runtime = await loadRuntimeJson(env, taskId);
  console.log(`automation_agents_list taskId=${taskId} count=${runtime.jobs?.length || 0}`);
  return json(request, env, { agents: runtime.jobs || [] });
}

// POST /api/tasks/:id/automation-agents/preview
async function handlePreviewAutomationAgent(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  if (!env.ANTHROPIC_API_KEY) {
    return json(request, env, { error: 'ANTHROPIC_API_KEY not configured' }, 500);
  }

  const body = await request.json() as { description?: string };
  if (!body.description?.trim()) {
    return json(request, env, { error: 'description is required' }, 400);
  }

  try {
    const result = await generateAgentConfig(body.description, env.ANTHROPIC_API_KEY);
    console.log(`automation_agent_preview taskId=${taskId} id=${result.config.id}`);
    return json(request, env, result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return json(request, env, { error: `Failed to generate agent: ${msg}` }, 500);
  }
}

// POST /api/tasks/:id/automation-agents
async function handleCreateAutomationAgent(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);
  if (!hasTaskRole(access, 'editor')) return json(request, env, { error: 'Insufficient permissions' }, 403);

  // Plan gate is handled upstream via getBillingAccess() (see automation-agents POST route).

  if (!env.ANTHROPIC_API_KEY) {
    return json(request, env, { error: 'ANTHROPIC_API_KEY not configured' }, 500);
  }

  const body = await request.json() as { description?: string };
  if (!body.description?.trim()) {
    return json(request, env, { error: 'description is required' }, 400);
  }

  try {
    const { config } = await generateAgentConfig(body.description, env.ANTHROPIC_API_KEY);

    const runtime = await loadRuntimeJson(env, taskId);
    if (!Array.isArray(runtime.jobs)) runtime.jobs = [];

    // Prevent duplicate ids
    const existingIds = new Set(runtime.jobs.map(j => j.id));
    if (existingIds.has(config.id)) {
      config.id = `${config.id}_${Date.now()}`;
    }

    runtime.jobs.push(config);
    await saveRuntimeJson(env, taskId, runtime);

    console.log(`automation_agent_created taskId=${taskId} agentId=${config.id}`);
    return json(request, env, { agent: config });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return json(request, env, { error: `Failed to create agent: ${msg}` }, 500);
  }
}

// PATCH /api/tasks/:id/automation-agents/:jobId
async function handleToggleAutomationAgent(
  request: Request,
  taskId: string,
  jobId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);
  if (!hasTaskRole(access, 'editor')) return json(request, env, { error: 'Insufficient permissions' }, 403);

  const body = await request.json() as { enabled?: boolean };
  const runtime = await loadRuntimeJson(env, taskId);
  if (!Array.isArray(runtime.jobs)) return json(request, env, { error: 'Agent not found' }, 404);

  const decodedJobId = decodeURIComponent(jobId);
  const job = runtime.jobs.find(j => j.id === decodedJobId);
  if (!job) return json(request, env, { error: 'Agent not found' }, 404);

  if (typeof body.enabled === 'boolean') {
    job.enabled = body.enabled;
    job.disabled = !body.enabled;
  }

  await saveRuntimeJson(env, taskId, runtime);
  console.log(`automation_agent_toggled taskId=${taskId} agentId=${decodedJobId} enabled=${job.enabled}`);
  return json(request, env, { agent: job });
}

// DELETE /api/tasks/:id/automation-agents/:jobId
async function handleDeleteAutomationAgent(
  request: Request,
  taskId: string,
  jobId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);
  if (!hasTaskRole(access, 'editor')) return json(request, env, { error: 'Insufficient permissions' }, 403);

  const runtime = await loadRuntimeJson(env, taskId);
  if (!Array.isArray(runtime.jobs)) return json(request, env, { ok: true });

  const decodedJobId = decodeURIComponent(jobId);
  const before = runtime.jobs.length;
  runtime.jobs = runtime.jobs.filter(j => j.id !== decodedJobId);
  await saveRuntimeJson(env, taskId, runtime);

  console.log(`automation_agent_deleted taskId=${taskId} agentId=${decodedJobId} removed=${before - runtime.jobs.length}`);

  // Clean up billing row if it exists (null stripe — Stripe item removed via billing portal)
  await disableAgentBilling(env.DB as any, null, { userId: requestContext.userId, taskId, jobId: decodedJobId });

  return json(request, env, { ok: true });
}

// POST /api/tasks/:id/automation-agents/:jobId/activate — M9.3 per-agent billing
async function handleActivateAutomationAgent(
  request: Request,
  taskId: string,
  jobId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);
  if (!hasTaskRole(access, 'editor')) return json(request, env, { error: 'Insufficient permissions' }, 403);

  let body: { planType?: string };
  try {
    body = await request.json() as { planType?: string };
  } catch {
    return json(request, env, { error: 'Invalid JSON body. Expected: { "planType": "agent_lite" | "agent_standard" | "agent_power" }' }, 400);
  }
  const validPlans: AgentPlanType[] = ['agent_lite', 'agent_standard', 'agent_power'];
  if (body.planType && !validPlans.includes(body.planType as AgentPlanType)) {
    return json(request, env, { error: `Invalid planType: "${body.planType}". Must be one of: ${validPlans.join(', ')}` }, 400);
  }
  const planType: AgentPlanType = (body.planType as AgentPlanType) || 'agent_standard';

  // Check billing access for bypass support
  const billingAccess = await getBillingAccess(env.DB as any, requestContext.userId, env);

  // Look up user's Stripe subscription ID
  const sub = await getOrCreateSubscription(env.DB as any, requestContext.userId);
  const stripeSubId = sub.stripe_subscription_id ?? null;

  // Resolve price ID from env
  const priceEnvMap: Record<AgentPlanType, string | undefined> = {
    agent_lite: env.STRIPE_PRICE_AGENT_LITE,
    agent_standard: env.STRIPE_PRICE_AGENT_STANDARD,
    agent_power: env.STRIPE_PRICE_AGENT_POWER,
  };
  const stripePriceId = priceEnvMap[planType] || undefined;

  let stripe = null;
  if (env.STRIPE_SECRET_KEY) {
    const { default: Stripe } = await import('stripe');
    stripe = new Stripe(env.STRIPE_SECRET_KEY, {
      apiVersion: '2025-02-24.acacia',
      httpClient: Stripe.createFetchHttpClient(),
    });
  }

  const decodedJobId = decodeURIComponent(jobId);
  const agentSub = await enableAgentBilling(env.DB as any, stripe, {
    userId: requestContext.userId,
    taskId,
    jobId: decodedJobId,
    planType,
    stripeSubscriptionId: stripeSubId,
    stripePriceId,
  });

  console.log('agent_activated', { userId: requestContext.userId, taskId, jobId: decodedJobId, planType, bypass: billingAccess.hasInternalBypass });
  return json(request, env, { agentSubscription: agentSub });
}

// GET /api/tasks/:id/automation-agents/:jobId/subscription — M9.3 billing status
async function handleGetAutomationAgentSubscription(
  request: Request,
  taskId: string,
  jobId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const decodedJobId = decodeURIComponent(jobId);
  const sub = await getAgentSubscription(env.DB as any, requestContext.userId, taskId, decodedJobId);
  return json(request, env, { subscription: sub });
}

// GET /api/tasks/:id/automation-agents/:jobId/runs
async function handleGetAutomationAgentRuns(
  request: Request,
  taskId: string,
  jobId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  // Forward to AppRuntime DO if available
  if (env.APP_RUNTIME) {
    try {
      const doId = env.APP_RUNTIME.idFromName(taskId);
      const stub = env.APP_RUNTIME.get(doId);
      const decodedJobId = decodeURIComponent(jobId);
      const doResp = await stub.fetch(
        new Request(`https://internal/runs?jobId=${encodeURIComponent(decodedJobId)}`)
      );
      const data = await doResp.json<{ runs: unknown[] }>();
      return json(request, env, data);
    } catch (err: unknown) {
      console.warn(`automation_agent_runs_do_error taskId=${taskId}`, err);
    }
  }

  // Fallback: query D1 directly
  try {
    const decodedJobId = decodeURIComponent(jobId);
    const rows = await env.DB.prepare(
      `SELECT * FROM "${taskId}_job_runs" WHERE job_id = ? ORDER BY started_at DESC LIMIT 20`
    ).bind(decodedJobId).all();
    return json(request, env, { runs: rows.results || [] });
  } catch {
    return json(request, env, { runs: [] });
  }
}

// POST /api/tasks/:id/automation-agents/:jobId/run
async function handleRunAutomationAgent(
  request: Request,
  taskId: string,
  jobId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);
  if (!hasTaskRole(access, 'editor')) return json(request, env, { error: 'Insufficient permissions' }, 403);

  if (!env.APP_RUNTIME) {
    return json(request, env, { error: 'APP_RUNTIME not configured' }, 500);
  }

  try {
    const doId = env.APP_RUNTIME.idFromName(taskId);
    const stub = env.APP_RUNTIME.get(doId);
    const decodedJobId = decodeURIComponent(jobId);
    const doResp = await stub.fetch(
      new Request(`https://internal/trigger?jobId=${encodeURIComponent(decodedJobId)}`, { method: 'POST' })
    );
    const data = await doResp.json<unknown>();
    console.log(`automation_agent_triggered taskId=${taskId} agentId=${decodedJobId}`);
    return json(request, env, data as Record<string, unknown>);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return json(request, env, { error: `Failed to trigger agent: ${msg}` }, 500);
  }
}
