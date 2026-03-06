'use client';

/**
 * EmailSettings — notification preference panel.
 *
 * Assumptions:
 *   - GET /api/email/preferences returns { build_complete, build_failed, daily_summary }
 *     as booleans. If the endpoint doesn't exist yet (route not wired in index.ts),
 *     the component degrades to showing defaults.
 *   - PATCH /api/email/preferences accepts a partial body of the same shape.
 *   - Auth token is passed as Authorization: Bearer header, obtained from
 *     sessionStorage key "agentbox_token" (matching existing patterns in api.ts).
 *
 * TODO: Wire GET /api/email/preferences in index.ts (backend route not yet registered).
 * TODO: Wire PATCH /api/email/preferences in index.ts.
 */

import { useState, useEffect, useCallback } from 'react';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface NotificationPreferences {
  build_complete: boolean;
  build_failed: boolean;
  daily_summary: boolean;
}

const DEFAULT_PREFS: NotificationPreferences = {
  build_complete: true,
  build_failed: true,
  daily_summary: false,
};

const LABELS: Record<keyof NotificationPreferences, { title: string; description: string }> = {
  build_complete: {
    title: 'Build complete',
    description: 'Notify when your app finishes building successfully',
  },
  build_failed: {
    title: 'Build failed',
    description: 'Notify when a build encounters an error',
  },
  daily_summary: {
    title: 'Daily digest',
    description: 'A summary of your AgentBox activity each day',
  },
};

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------

function getAuthHeader(): Record<string, string> {
  const token =
    typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem('agentbox_token')
      : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function fetchPreferences(): Promise<NotificationPreferences> {
  // TODO: This endpoint must be registered in backend/src/index.ts as
  //       GET /api/email/preferences before this call will succeed.
  const res = await fetch('/api/email/preferences', {
    headers: { ...getAuthHeader() },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<NotificationPreferences>;
}

async function patchPreferences(
  key: keyof NotificationPreferences,
  value: boolean,
): Promise<void> {
  // TODO: This endpoint must be registered in backend/src/index.ts as
  //       PATCH /api/email/preferences before this call will succeed.
  const res = await fetch('/api/email/preferences', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeader(),
    },
    body: JSON.stringify({ [key]: value }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

// ---------------------------------------------------------------------------
// Toggle sub-component
// ---------------------------------------------------------------------------

interface ToggleRowProps {
  prefKey: keyof NotificationPreferences;
  enabled: boolean;
  saving: boolean;
  onChange: (key: keyof NotificationPreferences, value: boolean) => void;
}

function ToggleRow({ prefKey, enabled, saving, onChange }: ToggleRowProps) {
  const { title, description } = LABELS[prefKey];

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: '12px',
        padding: '10px 0',
        borderBottom: '1px solid var(--border)',
      }}
    >
      <div style={{ flex: 1 }}>
        <p
          style={{
            fontFamily: 'monospace',
            fontSize: '11px',
            color: 'var(--text-primary)',
            margin: '0 0 2px 0',
            letterSpacing: '0.03em',
          }}
        >
          {title}
        </p>
        <p
          style={{
            fontFamily: 'monospace',
            fontSize: '10px',
            color: 'var(--text-secondary)',
            margin: 0,
          }}
        >
          {description}
        </p>
      </div>

      {/* Toggle switch */}
      <button
        role="switch"
        aria-checked={enabled}
        aria-label={title}
        disabled={saving}
        onClick={() => onChange(prefKey, !enabled)}
        style={{
          flexShrink: 0,
          width: '28px',
          height: '16px',
          borderRadius: '8px',
          border: 'none',
          padding: 0,
          cursor: saving ? 'not-allowed' : 'pointer',
          background: enabled ? 'var(--accent, #22c55e)' : 'var(--border, #1f2937)',
          position: 'relative',
          opacity: saving ? 0.5 : 1,
          transition: 'background 0.15s ease',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: '2px',
            left: enabled ? '14px' : '2px',
            width: '12px',
            height: '12px',
            borderRadius: '50%',
            background: '#0a0a0a',
            transition: 'left 0.15s ease',
          }}
        />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function EmailSettings() {
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_PREFS);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<keyof NotificationPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchPreferences();
      setPrefs(data);
    } catch {
      // Silently use defaults if endpoint not yet wired
      setPrefs(DEFAULT_PREFS);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (expanded) load();
  }, [expanded, load]);

  const handleToggle = async (
    key: keyof NotificationPreferences,
    value: boolean,
  ) => {
    // Optimistic update
    setPrefs((prev) => ({ ...prev, [key]: value }));
    setSavingKey(key);
    setError(null);

    try {
      await patchPreferences(key, value);
    } catch {
      // Roll back on failure
      setPrefs((prev) => ({ ...prev, [key]: !value }));
      setError('Failed to save — please try again');
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div
      style={{
        border: '1px solid var(--border)',
        background: 'var(--bg-primary)',
      }}
    >
      {/* Header row — click to expand/collapse */}
      <button
        onClick={() => setExpanded((v) => !v)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
          padding: '8px 12px',
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {/* Bell icon */}
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            style={{ color: 'var(--text-secondary)', flexShrink: 0 }}
          >
            <path
              d="M7 1.5A4 4 0 003 5.5v1.707L1.5 9h11L11 7.207V5.5A4 4 0 007 1.5zM5.5 10.5a1.5 1.5 0 003 0"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span
            style={{
              fontFamily: 'monospace',
              fontSize: '10px',
              textTransform: 'uppercase',
              letterSpacing: '0.15em',
              color: 'var(--text-primary)',
            }}
          >
            Email Notifications
          </span>
        </div>

        {/* Chevron */}
        <svg
          width="10"
          height="10"
          viewBox="0 0 10 10"
          fill="none"
          style={{
            color: 'var(--text-tertiary)',
            transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.15s ease',
          }}
        >
          <path
            d="M2 4l3 3 3-3"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="square"
          />
        </svg>
      </button>

      {expanded && (
        <div
          style={{
            borderTop: '1px solid var(--border)',
            padding: '12px 12px 8px',
          }}
        >
          {loading ? (
            <p
              style={{
                fontFamily: 'monospace',
                fontSize: '10px',
                color: 'var(--text-tertiary)',
                margin: 0,
              }}
            >
              Loading...
            </p>
          ) : (
            <>
              {(Object.keys(LABELS) as Array<keyof NotificationPreferences>).map((key) => (
                <ToggleRow
                  key={key}
                  prefKey={key}
                  enabled={prefs[key]}
                  saving={savingKey === key}
                  onChange={handleToggle}
                />
              ))}

              {error && (
                <p
                  style={{
                    fontFamily: 'monospace',
                    fontSize: '10px',
                    color: 'var(--error, #ef4444)',
                    marginTop: '8px',
                    marginBottom: 0,
                  }}
                >
                  {error}
                </p>
              )}

              <p
                style={{
                  fontFamily: 'monospace',
                  fontSize: '9px',
                  color: 'var(--text-tertiary)',
                  marginTop: '10px',
                  marginBottom: 0,
                }}
              >
                Sent from notifications@box.j--a.net
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
