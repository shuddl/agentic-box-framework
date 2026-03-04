'use client';

import { useState, useEffect, useRef } from 'react';
import { useStore } from '@/store';
import { rollbackVersion, getSecretStatus } from '@/lib/api';
import type { SecretStatusItem } from '@/lib/api';
import { SignInButton, SignedIn, SignedOut, UserButton } from '@clerk/nextjs';
import { CollaborationModal } from '@features/collaboration/frontend';
// M2.1 / M6 — Email notification settings (Wave 2B)
import EmailSettings from '@features/email/frontend/EmailSettings';

interface TopBarProps {
  projectTitle?: string;
  clerkEnabled: boolean;
}

export default function TopBar({ projectTitle, clerkEnabled }: TopBarProps) {
  const selectedProjectId = useStore((s) => s.selectedProjectId);
  const setSelectedProject = useStore((s) => s.setSelectedProject);
  const previewMode = useStore((s) => s.previewMode);
  const setPreviewMode = useStore((s) => s.setPreviewMode);
  const previewUrl = useStore((s) => s.previewUrl);
  const activeModule = useStore((s) => s.activeModule);
  const setActiveModule = useStore((s) => s.setActiveModule);
  const buildVersion = useStore((s) => s.buildVersion);
  const mobilePane = useStore((s) => s.mobilePane);
  const setMobilePane = useStore((s) => s.setMobilePane);
  const [rollingBack, setRollingBack] = useState(false);
  const [showCollab, setShowCollab] = useState(false);
  // Settings dropdown (email notifications panel — Wave 2B M6)
  const [showSettings, setShowSettings] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);
  // Tracks whether any API keys required for building are missing.
  // Loaded once on mount so we can warn the user before they hit a build error.
  // Assumption: secrets are global (not per-project) so we load once regardless
  // of which project is selected.
  const [missingSecrets, setMissingSecrets] = useState<SecretStatusItem[]>([]);

  useEffect(() => {
    getSecretStatus()
      .then(({ secrets }) => {
        setMissingSecrets(secrets.filter((s) => !s.configured));
      })
      .catch(() => {}); // Non-critical — missing secrets are also surfaced via SSE
  }, []);

  // Close settings dropdown when clicking outside
  useEffect(() => {
    if (!showSettings) return;
    function handleClickOutside(e: MouseEvent) {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setShowSettings(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showSettings]);

  const handleRollback = async () => {
    if (!selectedProjectId || rollingBack || !buildVersion || buildVersion <= 1) return;
    setRollingBack(true);
    try {
      const result = await rollbackVersion(selectedProjectId);
      if (result.success) {
        useStore.getState().setBuildVersion(result.version);
      }
    } catch {
      // Rollback error handled via SSE broadcast
    } finally {
      setRollingBack(false);
    }
  };

  return (
    <header className="flex h-11 shrink-0 items-center justify-between border-b-2 border-[var(--border-strong)] bg-[var(--bg-primary)] px-4">
      {/* Left */}
      <div className="flex items-center gap-3">
        {selectedProjectId ? (
          <>
            <button
              onClick={() => setSelectedProject(null)}
              className="flex h-7 w-7 items-center justify-center border border-[var(--border)] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-95"
              aria-label="Back to projects"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M9 3L5 7l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
              </svg>
            </button>
            <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[var(--text-primary)] truncate max-w-[180px] md:max-w-[300px]">
              {projectTitle || 'Untitled'}
            </span>
            {buildVersion !== null && buildVersion > 0 && (
              <div className="flex items-center gap-1 shrink-0">
                <span className="font-mono text-[9px] uppercase tracking-[0.1em] px-1.5 py-0.5 bg-[var(--accent)] text-[var(--bg-primary)]">
                  v{buildVersion}
                </span>
                {buildVersion > 1 && (
                  <button
                    onClick={handleRollback}
                    disabled={rollingBack}
                    className="flex h-5 items-center gap-0.5 border border-[var(--border)] px-1.5 font-mono text-[8px] uppercase tracking-[0.1em] text-[var(--text-tertiary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-40"
                    title={`Roll back to v${buildVersion - 1}`}
                  >
                    <svg width="8" height="8" viewBox="0 0 10 10" fill="none">
                      <path d="M3 1v3H0M0.3 4A4.5 4.5 0 1 1 1 7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="square" />
                    </svg>
                    {rollingBack ? '...' : 'Undo'}
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="flex items-center gap-4">
            <a href="/" className="flex items-center gap-3">
              <div className="flex h-6 w-6 items-center justify-center border-2 border-[var(--accent)]">
                <span className="font-mono text-[10px] font-bold text-[var(--accent)]">A</span>
              </div>
              <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--text-primary)]">
                AgentBox
              </span>
            </a>
            <a href="/templates" className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors">
              Templates
            </a>
            <a href="/team" className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors">
              Team
            </a>
          </div>
        )}
      </div>

      {/* Center — view toggle + mobile pane toggle */}
      <div className="flex items-center gap-2">
        {selectedProjectId && (
          <>
            {/* Mobile pane toggle */}
            <div className="flex md:hidden">
              <button
                onClick={() => setMobilePane(mobilePane === 'chat' ? 'preview' : 'chat')}
                className="flex h-7 items-center gap-1 border border-[var(--border)] px-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-95"
              >
                {mobilePane === 'chat' ? (
                  <>
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <circle cx="5" cy="5" r="2" stroke="currentColor" strokeWidth="1" />
                      <path d="M0 5s2-4 5-4 5 4 5 4-2 4-5 4-5-4-5-4z" stroke="currentColor" strokeWidth="1" />
                    </svg>
                    Preview
                  </>
                ) : (
                  <>
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <path d="M1 2h8M1 5h5M1 8h6" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
                    </svg>
                    Chat
                  </>
                )}
              </button>
            </div>

            {/* Desktop view toggle */}
            <div className="hidden md:flex items-center">
              {(['preview', 'code'] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => {
                    setPreviewMode(v);
                    if (activeModule !== 'default') setActiveModule('default');
                  }}
                  className={`
                    flex items-center gap-1.5 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r first:border-l transition-all
                    ${previewMode === v && activeModule === 'default'
                      ? 'border-[var(--border-strong)] bg-[var(--text-primary)] text-[var(--bg-primary)]'
                      : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                    }
                  `}
                >
                  {v === 'preview' && (
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <circle cx="5" cy="5" r="2" stroke="currentColor" strokeWidth="1" />
                      <path d="M0 5s2-4 5-4 5 4 5 4-2 4-5 4-5-4-5-4z" stroke="currentColor" strokeWidth="1" />
                    </svg>
                  )}
                  {v === 'code' && (
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <path d="M3 2L0 5l3 3M7 2l3 3-3 3" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
                    </svg>
                  )}
                  {v}
                </button>
              ))}

              {/* Image generator toggle */}
              <button
                onClick={() => setActiveModule(activeModule === 'image_generator' ? 'default' : 'image_generator')}
                className={`
                  flex items-center gap-1.5 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r transition-all
                  ${activeModule === 'image_generator'
                    ? 'border-[var(--border-strong)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }
                `}
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <rect x="1" y="1.5" width="8" height="7" rx="0.5" stroke="currentColor" strokeWidth="1" />
                  <circle cx="3.5" cy="4" r="1" fill="currentColor" />
                  <path d="M1 7.5l2.5-2.5 1.5 1.5 1.5-2L9 7.5" stroke="currentColor" strokeWidth="0.8" strokeLinejoin="round" />
                </svg>
                Image
              </button>

              {/* Task 10: Specialist agents toggle */}
              <button
                onClick={() => setActiveModule(activeModule === 'agents' ? 'default' : 'agents')}
                className={`
                  flex items-center gap-1.5 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r transition-all
                  ${activeModule === 'agents'
                    ? 'border-[var(--border-strong)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }
                `}
                title="Specialist Agents"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M5 1L6.5 4H10L7 6L8.5 9.5L5 7.5L1.5 9.5L3 6L0 4H3.5L5 1Z" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" fill="none" />
                </svg>
                Agents
              </button>

              {/* Task 9: Control panel toggle */}
              <button
                onClick={() => setActiveModule(activeModule === 'control_panel' ? 'default' : 'control_panel')}
                className={`
                  flex items-center gap-1.5 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r transition-all
                  ${activeModule === 'control_panel'
                    ? 'border-[var(--border-strong)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }
                `}
                title="App Control Panel"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <rect x="0.5" y="0.5" width="9" height="9" rx="0.5" stroke="currentColor" strokeWidth="1" />
                  <path d="M0.5 3.5h9" stroke="currentColor" strokeWidth="1" />
                  <circle cx="2.5" cy="2" r="0.7" fill="currentColor" />
                  <circle cx="4.5" cy="2" r="0.7" fill="currentColor" />
                </svg>
                Panel
              </button>
            </div>
          </>
        )}
      </div>

      {/* Right */}
      <div className="flex items-center gap-3">
        {selectedProjectId && (
          <button
            onClick={() => setShowCollab(true)}
            className="flex items-center gap-1.5 border border-[var(--border)] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-95"
            aria-label="Share project"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <circle cx="8" cy="2" r="1.5" stroke="currentColor" strokeWidth="1" />
              <circle cx="2" cy="5" r="1.5" stroke="currentColor" strokeWidth="1" />
              <circle cx="8" cy="8" r="1.5" stroke="currentColor" strokeWidth="1" />
              <path d="M3.4 4.3L6.6 2.7M3.4 5.7L6.6 7.3" stroke="currentColor" strokeWidth="0.9" />
            </svg>
            Share
          </button>
        )}

        {/* Settings dropdown — email notifications (Wave 2B M6) */}
        <div ref={settingsRef} className="relative">
          <button
            onClick={() => setShowSettings((v) => !v)}
            className={`flex h-7 w-7 items-center justify-center border transition-all active:scale-95 ${
              showSettings
                ? 'border-[var(--border-strong)] text-[var(--text-primary)] bg-[var(--bg-hover)]'
                : 'border-[var(--border)] text-[var(--text-tertiary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
            aria-label="Settings"
            title="Notification settings"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <circle cx="6" cy="6" r="2" stroke="currentColor" strokeWidth="1" />
              <path d="M6 1v1.5M6 9.5V11M1 6h1.5M9.5 6H11M2.4 2.4l1.1 1.1M8.5 8.5l1.1 1.1M9.6 2.4L8.5 3.5M3.5 8.5L2.4 9.6" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
            </svg>
          </button>

          {showSettings && (
            <div className="absolute right-0 top-full z-50 mt-1 w-72 border border-[var(--border)] bg-[#111]">
              <div className="border-b border-[var(--border)] px-3 py-2">
                <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
                  Settings
                </span>
              </div>
              <div className="p-2">
                <EmailSettings />
              </div>
            </div>
          )}
        </div>
        {selectedProjectId && previewUrl && (
          <a
            href={previewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center gap-1.5 border-2 border-[var(--border-strong)] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-primary)] transition-all hover:bg-[var(--text-primary)] hover:text-[var(--bg-primary)] active:scale-95"
          >
            Publish
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
              <path d="M3 7L7 3M7 3H4M7 3v3" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
            </svg>
          </a>
        )}
        {clerkEnabled && (
          <>
            <SignedOut>
              <SignInButton mode="modal">
                <button className="border border-[var(--border)] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]">
                  Sign in
                </button>
              </SignInButton>
            </SignedOut>
            <SignedIn>
              <UserButton afterSignOutUrl="/sign-in" />
            </SignedIn>
          </>
        )}

        {/* Red status indicator */}
        <div className="h-2.5 w-2.5 bg-[var(--accent)] animate-pulse-dot" />
      </div>

      {/* Collaboration modal — rendered outside the flex row so it overlays the full viewport */}
      {showCollab && selectedProjectId && (
        <CollaborationModal
          taskId={selectedProjectId}
          onClose={() => setShowCollab(false)}
        />
      )}
    </header>
  );
}
