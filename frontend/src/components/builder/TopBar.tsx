'use client';

import { useState } from 'react';
import { useStore } from '@/store';
import type { ActiveModule } from '@/store';
import { rollbackVersion } from '@/lib/api';
import { SignInButton, SignedIn, SignedOut, UserButton } from '@clerk/nextjs';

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
          <div className="flex items-center gap-3">
            <div className="flex h-6 w-6 items-center justify-center border-2 border-[var(--accent)]">
              <span className="font-mono text-[10px] font-bold text-[var(--accent)]">A</span>
            </div>
            <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--text-primary)]">
              AgentBox
            </span>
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
            </div>
          </>
        )}
      </div>

      {/* Right */}
      <div className="flex items-center gap-3">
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
    </header>
  );
}
