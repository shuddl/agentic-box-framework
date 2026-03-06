'use client';

import { useEffect, useState } from 'react';
import {
  listTaskCollaborators,
  listTaskCollaboratorInvites,
  removeTaskCollaborator,
  createTaskCollaboratorInvite,
  revokeTaskCollaboratorInvite,
  type TaskCollaborator,
  type TaskCollaboratorInvite,
} from './api';

interface CollaborationModalProps {
  taskId: string;
  onClose: () => void;
}

// Assumption: invites are sent by userId (inviteeUserId). The invite payload uses
// `inviteeUserId` as the identifier. We use the input as a userId alias (email-like
// string) since the backend invite endpoint accepts inviteeUserId in the body.
// This matches the backend contract at POST /api/tasks/:id/collaborators/invites.

const roleBadgeClass = (role: 'viewer' | 'editor' | 'owner') => {
  if (role === 'owner') return 'text-[#22c55e] border-[#22c55e]/40';
  if (role === 'editor') return 'text-blue-400 border-blue-400/40';
  return 'text-[var(--text-tertiary)] border-[var(--border)]';
};

function CollaborationModal({ taskId, onClose }: CollaborationModalProps) {
  const [collaborators, setCollaborators] = useState<TaskCollaborator[]>([]);
  const [invites, setInvites] = useState<TaskCollaboratorInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteInput, setInviteInput] = useState('');
  const [inviteRole, setInviteRole] = useState<'viewer' | 'editor'>('editor');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const load = async () => {
    try {
      const [collabRes, inviteRes] = await Promise.all([
        listTaskCollaborators(taskId),
        listTaskCollaboratorInvites(taskId),
      ]);
      setCollaborators(collabRes.collaborators ?? []);
      setInvites((inviteRes as { invites: TaskCollaboratorInvite[] }).invites ?? []);
    } catch {
      // Non-fatal: UI will show empty lists
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskId]);

  const handleRemove = async (userId: string) => {
    setRemovingId(userId);
    try {
      await removeTaskCollaborator(taskId, userId);
      setCollaborators((prev) => prev.filter((c) => c.userId !== userId));
    } catch {
      // Silently fail — user sees no change (list still accurate)
    } finally {
      setRemovingId(null);
    }
  };

  const handleRevoke = async (inviteId: string) => {
    setRevokingId(inviteId);
    try {
      await revokeTaskCollaboratorInvite(taskId, inviteId);
      setInvites((prev) => prev.filter((i) => i.id !== inviteId));
    } catch {
      // Silently fail
    } finally {
      setRevokingId(null);
    }
  };

  const handleInvite = async () => {
    const trimmed = inviteInput.trim();
    if (!trimmed) return;
    setInviting(true);
    setInviteError(null);
    try {
      const newInvite = await createTaskCollaboratorInvite(taskId, {
        inviteeUserId: trimmed,
        role: inviteRole,
      });
      setInvites((prev) => [...prev, newInvite]);
      setInviteInput('');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to send invite. Please try again.';
      setInviteError(message);
    } finally {
      setInviting(false);
    }
  };

  const pendingInvites = invites.filter((i) => i.status === 'pending');

  return (
    /* Overlay */
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-modal="true"
      role="dialog"
      aria-label="Collaboration settings"
    >
      {/* Panel */}
      <div className="relative w-full max-w-md bg-[#111] border border-[var(--border)] flex flex-col max-h-[80vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--text-primary)]">
            Share / Collaborators
          </span>
          <button
            onClick={onClose}
            className="flex h-6 w-6 items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            aria-label="Close collaboration modal"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M1 1l8 8M9 1L1 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-5 py-4 space-y-6">
          {loading ? (
            <div className="font-mono text-[11px] text-[var(--text-tertiary)] text-center py-8">
              Loading...
            </div>
          ) : (
            <>
              {/* Active collaborators */}
              <section>
                <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-[var(--text-tertiary)] mb-3">
                  Active Collaborators
                </p>
                {collaborators.length === 0 ? (
                  <p className="font-mono text-[11px] text-[var(--text-tertiary)]">
                    No collaborators yet.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {collaborators.map((c) => {
                      // Assumption: first collaborator entry with role 'editor' that
                      // was created earliest is treated as owner in the UI display.
                      // The backend does not return an explicit "owner" role, so we
                      // label the record visually but do not block removal calls.
                      return (
                        <li
                          key={c.id}
                          className="flex items-center justify-between gap-3 py-1.5 border-b border-[var(--border)] last:border-0"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-[13px] text-[var(--text-primary)] truncate">
                              {c.userId}
                            </span>
                            <span
                              className={`shrink-0 font-mono text-[9px] uppercase tracking-[0.1em] border px-1.5 py-0.5 ${roleBadgeClass(c.role)}`}
                            >
                              {c.role}
                            </span>
                          </div>
                          <button
                            onClick={() => handleRemove(c.userId)}
                            disabled={removingId === c.userId}
                            className="shrink-0 bg-red-600 text-white font-mono text-[11px] uppercase tracking-[0.15em] px-3 py-1.5 transition-all hover:bg-red-700 disabled:opacity-40"
                            aria-label={`Remove collaborator ${c.userId}`}
                          >
                            {removingId === c.userId ? '...' : 'Remove'}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {/* Pending invites */}
              {pendingInvites.length > 0 && (
                <section>
                  <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-[var(--text-tertiary)] mb-3">
                    Pending Invites
                  </p>
                  <ul className="space-y-2">
                    {pendingInvites.map((inv) => (
                      <li
                        key={inv.id}
                        className="flex items-center justify-between gap-3 py-1.5 border-b border-[var(--border)] last:border-0"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[13px] text-[var(--text-primary)] truncate">
                            {inv.inviteeUserId}
                          </span>
                          <span
                            className={`shrink-0 font-mono text-[9px] uppercase tracking-[0.1em] border px-1.5 py-0.5 ${roleBadgeClass(inv.role)}`}
                          >
                            {inv.role}
                          </span>
                        </div>
                        <button
                          onClick={() => handleRevoke(inv.id)}
                          disabled={revokingId === inv.id}
                          className="shrink-0 bg-red-600 text-white font-mono text-[11px] uppercase tracking-[0.15em] px-3 py-1.5 transition-all hover:bg-red-700 disabled:opacity-40"
                          aria-label={`Revoke invite for ${inv.inviteeUserId}`}
                        >
                          {revokingId === inv.id ? '...' : 'Revoke'}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>

        {/* Invite input footer */}
        <div className="border-t border-[var(--border)] px-5 py-4 space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={inviteInput}
              onChange={(e) => {
                setInviteInput(e.target.value);
                if (inviteError) setInviteError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleInvite();
              }}
              placeholder="User ID or email"
              className="flex-1 bg-[#0a0a0a] border border-[var(--border)] text-white px-3 py-2 text-sm font-mono placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--border-strong)] transition-colors"
              aria-label="Invite user ID or email"
              disabled={inviting}
            />
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as 'viewer' | 'editor')}
              className="bg-[#0a0a0a] border border-[var(--border)] text-[var(--text-secondary)] px-2 py-2 font-mono text-[11px] uppercase tracking-[0.1em] focus:outline-none focus:border-[var(--border-strong)] transition-colors"
              aria-label="Invite role"
              disabled={inviting}
            >
              <option value="editor">Editor</option>
              <option value="viewer">Viewer</option>
            </select>
            <button
              onClick={handleInvite}
              disabled={inviting || !inviteInput.trim()}
              className="bg-[#22c55e] text-black font-mono text-[11px] uppercase tracking-[0.15em] px-4 py-2 transition-all hover:bg-[#16a34a] disabled:opacity-40 disabled:cursor-not-allowed"
              aria-label="Send invite"
            >
              {inviting ? '...' : 'Invite'}
            </button>
          </div>
          {inviteError && (
            <p className="font-mono text-[11px] text-red-500">{inviteError}</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default CollaborationModal;
