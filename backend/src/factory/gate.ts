/**
 * Quality gate. Every named check writes pass or fail. One fail blocks release.
 *
 * Assumptions:
 * - The gate reads the preview URL already stored for the task. The caller cannot supply a URL.
 * - Checks that need a stored record fail until that record exists. They do not pass by default.
 * - A passed gate is not a release. Release stays a separate record.
 */

export type GateResult = 'pass' | 'fail';

export interface GateCheck {
  id: string;
  name: string;
  result: GateResult;
  detail: string;
}

export interface GateRun {
  id: string;
  taskId: string;
  passed: boolean;
  checks: GateCheck[];
  createdAt: string;
}

interface TaskGateRow {
  id: string;
  user_id: string;
  status: string | null;
  preview_url: string | null;
}

const PLACEHOLDER = /lorem ipsum|coming soon|placeholder|todo:|your text here/i;
const ACTION = /\b(book|buy|order|request|subscribe|contact|pay|checkout)\b/i;
const CHARGE = /\$\s?\d|\bprice\b|\bpay\b|\bcheckout\b/i;

function check(id: string, name: string, result: GateResult, detail: string): GateCheck {
  return { id, name, result, detail };
}

function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function internalLinks(html: string, pageUrl: string): string[] {
  const base = new URL(pageUrl);
  const hrefs = [...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((match) => match[1]);
  const links: string[] = [];
  for (const href of hrefs) {
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) continue;
    try {
      const resolved = new URL(href, base);
      if (resolved.origin === base.origin) links.push(resolved.toString());
    } catch {
      // Ignore hrefs that are not URLs.
    }
  }
  return [...new Set(links)].slice(0, 20);
}

async function fetchPage(url: string): Promise<{ ok: boolean; status: number; body: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { redirect: 'follow', signal: controller.signal });
    const body = await response.text();
    return { ok: response.ok, status: response.status, body };
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'fetch failed';
    return { ok: false, status: 0, body: detail };
  } finally {
    clearTimeout(timer);
  }
}

export async function evaluateGate(previewUrl: string | null): Promise<GateCheck[]> {
  if (!previewUrl || !/^https?:\/\//i.test(previewUrl)) {
    const missing = 'No preview URL is stored for this product.';
    return [
      check('load', 'Load', 'fail', missing),
      check('primary_action', 'Primary action', 'fail', missing),
      check('mobile', 'Mobile', 'fail', 'Mobile check is not recorded.'),
      check('copy', 'Copy', 'fail', missing),
      check('visual', 'Visual', 'fail', 'Visual bar is not recorded.'),
      check('links', 'Links', 'fail', missing),
      check('tracking', 'Tracking', 'fail', 'Visit and primary-action tracking are not recorded.'),
      check('money', 'Money path', 'fail', missing),
      check('rollback', 'Rollback', 'fail', 'No checkpoint restore is recorded.'),
      check('claims', 'Claims', 'fail', 'Claim sources are not recorded.'),
    ];
  }

  const page = await fetchPage(previewUrl);
  const text = page.ok ? visibleText(page.body) : '';
  const checks: GateCheck[] = [];

  checks.push(
    page.ok && text.length > 0
      ? check('load', 'Load', 'pass', `Preview returned ${page.status} with visible text.`)
      : check('load', 'Load', 'fail', page.ok ? 'Preview returned no visible text.' : `Preview did not load (${page.status || page.body}).`),
  );

  const hasAction = page.ok && (ACTION.test(text) || /<form[\s>]/i.test(page.body) || /<button[\s>]/i.test(page.body));
  checks.push(
    check(
      'primary_action',
      'Primary action',
      'fail',
      hasAction
        ? 'A primary action is visible, but no stored action record exists yet.'
        : 'No primary action is visible, and no stored action record exists.',
    ),
  );

  checks.push(check('mobile', 'Mobile', 'fail', 'Mobile check is not recorded.'));

  const copyFail = !page.ok || text.length < 40 || PLACEHOLDER.test(text);
  checks.push(
    copyFail
      ? check('copy', 'Copy', 'fail', !page.ok ? 'Copy could not be read because the preview did not load.' : PLACEHOLDER.test(text) ? 'Placeholder copy is still on the page.' : 'The offer text is too short to judge.')
      : check('copy', 'Copy', 'pass', 'The page has offer text and no placeholder phrases.'),
  );

  checks.push(check('visual', 'Visual', 'fail', 'Visual bar is not recorded.'));

  if (!page.ok) {
    checks.push(check('links', 'Links', 'fail', 'Links could not be checked because the preview did not load.'));
  } else {
    const links = internalLinks(page.body, previewUrl);
    const broken: string[] = [];
    for (const link of links) {
      const result = await fetchPage(link);
      if (!result.ok) broken.push(link);
    }
    checks.push(
      broken.length === 0
        ? check('links', 'Links', 'pass', links.length === 0 ? 'No internal links were found.' : `${links.length} internal links loaded.`)
        : check('links', 'Links', 'fail', `Broken internal links: ${broken.slice(0, 3).join(', ')}`),
    );
  }

  checks.push(check('tracking', 'Tracking', 'fail', 'Visit and primary-action tracking are not recorded.'));

  if (!page.ok) {
    checks.push(check('money', 'Money path', 'fail', 'Money path could not be checked because the preview did not load.'));
  } else if (!CHARGE.test(text)) {
    checks.push(check('money', 'Money path', 'pass', 'The page does not present a charge.'));
  } else if (/\btest\b/i.test(text)) {
    checks.push(check('money', 'Money path', 'pass', 'A charge is shown and the page labels a test path.'));
  } else {
    checks.push(check('money', 'Money path', 'fail', 'A charge is shown and no test payment path is labeled.'));
  }

  checks.push(check('rollback', 'Rollback', 'fail', 'No checkpoint restore is recorded.'));
  checks.push(check('claims', 'Claims', 'fail', 'Claim sources are not recorded.'));
  return checks;
}

export async function runFactoryGate(db: D1Database, userId: string, taskId: string): Promise<GateRun> {
  const task = await db
    .prepare(
      `SELECT t.id, t.user_id, t.status, p.preview_url
       FROM tasks t
       LEFT JOIN previews p ON p.task_id = t.id AND p.id = (
         SELECT id FROM previews WHERE task_id = t.id ORDER BY created_at DESC LIMIT 1
       )
       WHERE t.id = ? AND t.user_id = ?`,
    )
    .bind(taskId, userId)
    .first<TaskGateRow>();

  if (!task) {
    throw new Error('Product not found');
  }

  const checks = await evaluateGate(task.preview_url);
  const passed = checks.every((item) => item.result === 'pass');
  const run: GateRun = {
    id: `gate_${crypto.randomUUID()}`,
    taskId,
    passed,
    checks,
    createdAt: new Date().toISOString(),
  };

  await db
    .prepare(
      `INSERT INTO factory_gate_runs (id, task_id, user_id, passed, checks_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(run.id, taskId, userId, passed ? 1 : 0, JSON.stringify(checks), run.createdAt)
    .run();

  return run;
}

export async function latestGateRuns(db: D1Database, userId: string): Promise<Map<string, GateRun & { failCount: number }>> {
  const runs = new Map<string, GateRun & { failCount: number }>();
  try {
    const result = await db
      .prepare(
        `SELECT id, task_id, passed, checks_json, created_at
         FROM factory_gate_runs
         WHERE user_id = ?
         ORDER BY created_at DESC`,
      )
      .bind(userId)
      .all<{ id: string; task_id: string; passed: number; checks_json: string; created_at: string }>();

    const failCounts = new Map<string, number>();
    for (const row of result.results || []) {
      if (row.passed !== 1) failCounts.set(row.task_id, (failCounts.get(row.task_id) || 0) + 1);
      if (runs.has(row.task_id)) continue;
      let checks: GateCheck[] = [];
      try {
        checks = JSON.parse(row.checks_json) as GateCheck[];
      } catch {
        checks = [];
      }
      runs.set(row.task_id, {
        id: row.id,
        taskId: row.task_id,
        passed: row.passed === 1,
        checks,
        createdAt: row.created_at,
        failCount: 0,
      });
    }
    for (const [taskId, run] of runs) {
      run.failCount = failCounts.get(taskId) || 0;
    }
  } catch {
    // The gate table is absent until migration 045 is applied. Standing still loads.
  }
  return runs;
}
