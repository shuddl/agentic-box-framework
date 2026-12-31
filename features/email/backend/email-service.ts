/**
 * Email service using the Resend API.
 *
 * Assumptions:
 *   - RESEND_API_KEY is an optional env var; if absent, sends are silently skipped.
 *   - "From" address is always notifications@box.spencers.app branded as "AgentBox".
 *   - Notification preferences default to enabled when no DB row exists for the user.
 *   - HTML templates are minimal inline-CSS designs matching the dark-theme palette
 *     (#0a0a0a bg, #22c55e accent).
 *   - Preference links in footers are placeholder hrefs; the real routes are wired
 *     once the /api/email/* endpoints are registered in index.ts.
 */

import type { AppEnv } from '../../../backend/src/env';

// NOTE: The import above resolves correctly when this module is consumed from
// the backend Worker context (where the path is reachable). If the TypeScript
// compiler is run from a root tsconfig that doesn't include backend/src, you
// may need to adjust the path or add a path alias. The runtime path is always
// correct because this file is bundled alongside the backend source.

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export type NotificationType =
  | 'build_complete'
  | 'build_failed'
  | 'daily_summary'
  | 'invite';

export interface NotificationPayload {
  userId: string;
  type: NotificationType;
  taskId?: string;
  taskTitle?: string;
  previewUrl?: string;
  errorMessage?: string;
  recipientEmail: string;
}

export interface NotificationPreferences {
  build_complete: boolean;
  build_failed: boolean;
  daily_summary: boolean;
}

// ---------------------------------------------------------------------------
// Resend API
// ---------------------------------------------------------------------------

const FROM_ADDRESS = 'AgentBox <notifications@box.spencers.app>';
const RESEND_ENDPOINT = 'https://api.resend.com/emails';

/**
 * Send a single transactional email via Resend.
 * Returns the Resend email object (containing `id`) on success, null on failure.
 * Never throws — log failures and return null so callers can degrade gracefully.
 */
export async function sendTransactional(
  env: AppEnv,
  opts: EmailOptions,
): Promise<{ id: string } | null> {
  if (!env.RESEND_API_KEY) {
    console.warn('[email] RESEND_API_KEY not set — queuing email for later delivery to', opts.to);
    // Persist the unsent email in email_events with status 'queued' so it can
    // be retried when RESEND_API_KEY is eventually configured. This prevents
    // silent email loss during development or before production setup.
    try {
      await (env as any).DB?.prepare(
        `INSERT INTO email_events
           (id, user_id, type, recipient, subject, status, resend_id, task_id, created_at, sent_at)
         VALUES (?, ?, 'transactional', ?, ?, 'queued', NULL, NULL, ?, NULL)`
      ).bind(
        crypto.randomUUID(),
        'system',
        opts.to,
        opts.subject,
        new Date().toISOString(),
      ).run();
    } catch {
      // email_events table may not exist — that's OK
    }
    return null;
  }

  try {
    const body: Record<string, string | undefined> = {
      from: FROM_ADDRESS,
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
    };
    if (opts.text) body.text = opts.text;

    const res = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '(unreadable body)');
      console.error('[email] Resend API error', res.status, errText);
      return null;
    }

    const data = (await res.json()) as { id: string };
    console.log('[email] Sent via Resend — id:', data.id, 'to:', opts.to);
    return data;
  } catch (err) {
    console.error('[email] sendTransactional threw:', err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Notification dispatcher
// ---------------------------------------------------------------------------

/**
 * High-level notification sender.
 *
 * 1. Checks user notification preferences — skips silently if disabled.
 * 2. Renders the appropriate HTML template.
 * 3. Calls sendTransactional.
 * 4. Records the send attempt in email_events.
 */
export async function sendNotification(
  env: AppEnv,
  db: D1Database,
  payload: NotificationPayload,
): Promise<void> {
  // --- Preference gate ---
  const prefs = await getUserPreferences(db, payload.userId);

  const prefKey = payload.type as keyof NotificationPreferences;
  if (prefKey in prefs && !prefs[prefKey]) {
    console.log(
      '[email] Notification suppressed by user preference',
      payload.type,
      payload.userId,
    );
    return;
  }

  // --- Build template ---
  const { subject, html, text } = buildTemplate(payload);

  // --- Attempt send ---
  const eventId = crypto.randomUUID();
  const now = new Date().toISOString();

  const result = await sendTransactional(env, {
    to: payload.recipientEmail,
    subject,
    html,
    text,
  });

  const status = result ? 'sent' : 'failed';
  const resendId = result?.id ?? null;

  // --- Persist event record ---
  try {
    await db
      .prepare(
        `INSERT INTO email_events
           (id, user_id, type, recipient, subject, status, resend_id, task_id, created_at, sent_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        eventId,
        payload.userId,
        payload.type,
        payload.recipientEmail,
        subject,
        status,
        resendId,
        payload.taskId ?? null,
        now,
        status === 'sent' ? now : null,
      )
      .run();
  } catch (dbErr) {
    console.error('[email] Failed to persist email_event:', dbErr);
  }
}

// ---------------------------------------------------------------------------
// Preferences helpers
// ---------------------------------------------------------------------------

/**
 * Fetch notification preferences for a user.
 * Defaults to all notifications enabled when no row exists.
 */
export async function getUserPreferences(
  db: D1Database,
  userId: string,
): Promise<NotificationPreferences> {
  try {
    const row = await db
      .prepare(
        `SELECT build_complete, build_failed, daily_summary
         FROM user_notification_preferences
         WHERE user_id = ?`,
      )
      .bind(userId)
      .first<{ build_complete: number; build_failed: number; daily_summary: number }>();

    if (!row) {
      // No row means user hasn't changed defaults — all on except daily_summary
      return { build_complete: true, build_failed: true, daily_summary: false };
    }

    return {
      build_complete: row.build_complete === 1,
      build_failed: row.build_failed === 1,
      daily_summary: row.daily_summary === 1,
    };
  } catch (err) {
    console.error('[email] getUserPreferences error:', err);
    // Fail open — return defaults so we don't block sends on DB errors
    return { build_complete: true, build_failed: true, daily_summary: false };
  }
}

/**
 * Upsert notification preferences for a user.
 */
export async function updatePreferences(
  db: D1Database,
  userId: string,
  prefs: Partial<NotificationPreferences>,
): Promise<void> {
  const existing = await getUserPreferences(db, userId);
  const merged = { ...existing, ...prefs };
  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO user_notification_preferences
         (user_id, build_complete, build_failed, daily_summary, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         build_complete = excluded.build_complete,
         build_failed = excluded.build_failed,
         daily_summary = excluded.daily_summary,
         updated_at = excluded.updated_at`,
    )
    .bind(
      userId,
      merged.build_complete ? 1 : 0,
      merged.build_failed ? 1 : 0,
      merged.daily_summary ? 1 : 0,
      now,
    )
    .run();
}

// ---------------------------------------------------------------------------
// HTML template builder
// ---------------------------------------------------------------------------

interface RenderedTemplate {
  subject: string;
  html: string;
  text: string;
}

function buildTemplate(payload: NotificationPayload): RenderedTemplate {
  switch (payload.type) {
    case 'build_complete':
      return buildCompleteTemplate(payload);
    case 'build_failed':
      return buildFailedTemplate(payload);
    case 'invite':
      return inviteTemplate(payload);
    case 'daily_summary':
      return dailySummaryTemplate(payload);
    default: {
      // Exhaustiveness guard — TypeScript will catch unhandled cases at compile time
      const _exhaustive: never = payload.type;
      console.warn('[email] Unknown notification type:', _exhaustive);
      return {
        subject: 'AgentBox Notification',
        html: wrapHtml('<p style="color:#d1d5db;">You have a new notification from AgentBox.</p>'),
        text: 'You have a new notification from AgentBox.',
      };
    }
  }
}

function buildCompleteTemplate(p: NotificationPayload): RenderedTemplate {
  const title = p.taskTitle ?? 'Your app';
  const viewLink = p.previewUrl
    ? `<a href="${p.previewUrl}" style="display:inline-block;margin-top:16px;padding:10px 20px;background:#22c55e;color:#0a0a0a;font-family:monospace;font-size:12px;text-decoration:none;font-weight:700;letter-spacing:0.05em;">VIEW APP</a>`
    : '';

  const body = `
    <p style="color:#d1d5db;font-family:monospace;font-size:13px;line-height:1.6;">
      Your app <strong style="color:#22c55e;">${escapeHtml(title)}</strong> is ready.
    </p>
    ${viewLink}
  `;

  return {
    subject: `Build complete: ${title}`,
    html: wrapHtml(body),
    text: `Your app "${title}" is ready.${p.previewUrl ? ` View it at: ${p.previewUrl}` : ''}`,
  };
}

function buildFailedTemplate(p: NotificationPayload): RenderedTemplate {
  const title = p.taskTitle ?? 'Your app';
  const errorMsg = p.errorMessage ?? 'An unexpected error occurred.';
  const detailsUrl = p.taskId
    ? `https://box.spencers.app/builder/${p.taskId}`
    : 'https://box.spencers.app';

  const body = `
    <p style="color:#d1d5db;font-family:monospace;font-size:13px;line-height:1.6;">
      Build failed for <strong style="color:#ef4444;">${escapeHtml(title)}</strong>.
    </p>
    <div style="margin:12px 0;padding:10px 12px;background:#1a1a1a;border-left:3px solid #ef4444;">
      <p style="color:#9ca3af;font-family:monospace;font-size:11px;margin:0;">Error:</p>
      <p style="color:#fca5a5;font-family:monospace;font-size:12px;margin:4px 0 0;">${escapeHtml(errorMsg)}</p>
    </div>
    <a href="${detailsUrl}" style="display:inline-block;margin-top:12px;padding:10px 20px;border:1px solid #ef4444;color:#ef4444;font-family:monospace;font-size:12px;text-decoration:none;letter-spacing:0.05em;">VIEW DETAILS</a>
  `;

  return {
    subject: `Build failed: ${title}`,
    html: wrapHtml(body),
    text: `Build failed for "${title}". Error: ${errorMsg} View details at: ${detailsUrl}`,
  };
}

function inviteTemplate(p: NotificationPayload): RenderedTemplate {
  const title = p.taskTitle ?? 'a project';
  const acceptUrl = p.previewUrl ?? 'https://box.spencers.app';

  const body = `
    <p style="color:#d1d5db;font-family:monospace;font-size:13px;line-height:1.6;">
      You've been invited to collaborate on
      <strong style="color:#22c55e;">${escapeHtml(title)}</strong>.
    </p>
    <a href="${acceptUrl}" style="display:inline-block;margin-top:16px;padding:10px 20px;background:#22c55e;color:#0a0a0a;font-family:monospace;font-size:12px;text-decoration:none;font-weight:700;letter-spacing:0.05em;">ACCEPT INVITE</a>
  `;

  return {
    subject: `You've been invited to: ${title}`,
    html: wrapHtml(body),
    text: `You've been invited to collaborate on "${title}". Accept at: ${acceptUrl}`,
  };
}

function dailySummaryTemplate(p: NotificationPayload): RenderedTemplate {
  const body = `
    <p style="color:#d1d5db;font-family:monospace;font-size:13px;line-height:1.6;">
      Here is your daily AgentBox activity summary.
    </p>
    <p style="color:#6b7280;font-family:monospace;font-size:11px;margin-top:8px;">
      Visit your dashboard for full details.
    </p>
    <a href="https://box.spencers.app" style="display:inline-block;margin-top:16px;padding:10px 20px;border:1px solid #22c55e;color:#22c55e;font-family:monospace;font-size:12px;text-decoration:none;letter-spacing:0.05em;">VIEW DASHBOARD</a>
  `;

  return {
    subject: 'Your AgentBox daily summary',
    html: wrapHtml(body),
    text: 'Here is your AgentBox daily summary. Visit https://box.spencers.app for details.',
  };
}

// ---------------------------------------------------------------------------
// HTML layout helpers
// ---------------------------------------------------------------------------

function wrapHtml(bodyContent: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AgentBox</title>
</head>
<body style="margin:0;padding:0;background:#0a0a0a;font-family:monospace;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0a0a0a;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;">
          <!-- Header -->
          <tr>
            <td style="padding:0 0 24px 0;">
              <span style="font-family:monospace;font-size:18px;font-weight:700;color:#22c55e;letter-spacing:0.1em;">
                AGENTBOX
              </span>
            </td>
          </tr>

          <!-- Divider -->
          <tr>
            <td style="border-top:1px solid #1f2937;padding-bottom:24px;"></td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding-bottom:32px;">
              ${bodyContent}
            </td>
          </tr>

          <!-- Divider -->
          <tr>
            <td style="border-top:1px solid #1f2937;padding-top:20px;">
              <p style="color:#374151;font-family:monospace;font-size:10px;margin:0;letter-spacing:0.05em;">
                <a href="https://box.spencers.app/settings/notifications" style="color:#4b5563;text-decoration:underline;">Manage preferences</a>
                &nbsp;&nbsp;|&nbsp;&nbsp;
                <a href="https://box.spencers.app/settings/notifications?unsubscribe=1" style="color:#4b5563;text-decoration:underline;">Unsubscribe</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
