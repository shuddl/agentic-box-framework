'use client';

// Task 9: Per-App Control Panel
// Three-tab panel (Users / Domain / Redeploy) visible in the builder right pane
// when activeModule === 'control_panel'.
//
// Assumptions:
// - /api/tasks/:id/users endpoint returns { users: [...] } — returns empty array
//   gracefully if not yet deployed or no users have signed up.
// - triggerRedeploy already exists in api.ts (added in a prior commit).
// - publishedUrl comes from the store's previewUrl field.
// - onRollback is optional; when provided, shows a rollback button.

import { useEffect, useState } from 'react';
import { getAppUsers, triggerRedeploy } from '@/lib/api';

interface AppUser {
  id: string;
  email: string;
  role: string;
  display_name: string | null;
  created_at: string;
}

interface Props {
  taskId: string;
  publishedUrl: string | null;
  buildVersion?: number | null;
  onRollback?: () => void;
}

export default function ControlPanel({ taskId, publishedUrl, buildVersion, onRollback }: Props) {
  const [tab, setTab] = useState<'users' | 'domain' | 'danger'>('users');
  const [users, setUsers] = useState<AppUser[]>([]);
  const [redeploying, setRedeploying] = useState(false);

  useEffect(() => {
    if (tab === 'users') {
      getAppUsers(taskId).then(setUsers).catch(() => {});
    }
  }, [tab, taskId]);

  return (
    <div className="flex flex-col h-full text-sm">
      {/* Tab bar */}
      <div className="flex gap-3 border-b border-[var(--border)] px-4 pt-3 pb-0">
        {(['users', 'domain', 'danger'] as const).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`pb-2 text-xs capitalize border-b-2 transition-colors ${
              tab === t
                ? 'border-[var(--accent)] text-[var(--text-primary)]'
                : 'border-transparent text-[var(--text-secondary)]'
            }`}
          >
            {t === 'danger' ? 'Redeploy / Rollback' : t}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto p-4">
        {tab === 'users' && (
          <div className="flex flex-col gap-2">
            {users.length === 0 && (
              <p className="text-xs text-[var(--text-tertiary)]">
                No users yet — share your app link to get signups.
              </p>
            )}
            {users.map(u => (
              <div
                key={u.id}
                className="flex items-center justify-between border border-[var(--border)] rounded p-2"
              >
                <div>
                  <div className="text-xs font-medium">{u.email}</div>
                  <div className="text-[10px] text-[var(--text-tertiary)]">
                    {u.role} · joined {new Date(u.created_at).toLocaleDateString()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'domain' && (
          <div className="flex flex-col gap-3">
            {publishedUrl ? (
              <div>
                <div className="text-xs text-[var(--text-tertiary)] mb-1">Live URL</div>
                <div className="font-mono text-xs text-[var(--accent)] break-all">{publishedUrl}</div>
                <button
                  onClick={() => navigator.clipboard.writeText(publishedUrl)}
                  className="mt-1 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline"
                >
                  Copy link
                </button>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-tertiary)]">
                Publish your app first to get a live URL.
              </p>
            )}
          </div>
        )}

        {tab === 'danger' && (
          <div className="flex flex-col gap-3">
            <div>
              <div className="text-xs text-[var(--text-tertiary)] mb-1">
                Current version: v{buildVersion ?? 1}
              </div>
              <button
                onClick={async () => {
                  setRedeploying(true);
                  await triggerRedeploy(taskId).catch(() => {});
                  setRedeploying(false);
                }}
                disabled={redeploying}
                className="text-xs px-3 py-1.5 border border-[var(--border)] rounded hover:border-[var(--accent)] disabled:opacity-40"
              >
                {redeploying ? 'Redeploying...' : 'Redeploy latest version'}
              </button>
            </div>
            {onRollback && (
              <div>
                <button
                  onClick={onRollback}
                  className="text-xs px-3 py-1.5 border border-yellow-600 rounded text-yellow-500 hover:bg-yellow-600/10"
                >
                  Roll back to previous version
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
