'use client';

import { useStore } from '@/store';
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

  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--bg-secondary)] px-3">
      {/* Left */}
      <div className="flex items-center gap-2">
        {selectedProjectId ? (
          <>
            <button
              onClick={() => setSelectedProject(null)}
              className="rounded-md p-1.5 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              title="Back to projects"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M10 4L6 8l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <span className="text-sm font-medium text-[var(--text-primary)] truncate max-w-[200px]">
              {projectTitle || 'Untitled'}
            </span>
          </>
        ) : (
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent)]">
              <span className="text-xs font-bold text-white">A</span>
            </div>
            <span className="text-sm font-semibold text-[var(--text-primary)]">AgentBox</span>
          </div>
        )}
      </div>

      {/* Center — view toggle (only in builder) */}
      {selectedProjectId && (
        <div className="flex items-center gap-0.5 rounded-lg bg-[var(--bg-tertiary)] p-0.5">
          <button
            onClick={() => setPreviewMode('preview')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-all ${
              previewMode === 'preview'
                ? 'bg-[var(--surface-hover)] text-[var(--text-primary)]'
                : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'
            }`}
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <circle cx="6" cy="6" r="2" stroke="currentColor" strokeWidth="1.2" />
              <path d="M1 6s2-4 5-4 5 4 5 4-2 4-5 4-5-4-5-4z" stroke="currentColor" strokeWidth="1.2" />
            </svg>
            Preview
          </button>
          <button
            onClick={() => setPreviewMode('code')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-all ${
              previewMode === 'code'
                ? 'bg-[var(--surface-hover)] text-[var(--text-primary)]'
                : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'
            }`}
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M4 3L1 6l3 3M8 3l3 3-3 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Code
          </button>
        </div>
      )}

      {/* Right */}
      <div className="flex items-center gap-2">
        {selectedProjectId && previewUrl && (
          <a
            href={previewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
          >
            Publish
          </a>
        )}
        {clerkEnabled && (
          <>
            <SignedOut>
              <SignInButton mode="modal">
                <button className="rounded-md border border-[var(--border-hover)] px-3 py-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]">
                  Sign in
                </button>
              </SignInButton>
            </SignedOut>
            <SignedIn>
              <UserButton afterSignOutUrl="/" />
            </SignedIn>
          </>
        )}
      </div>
    </header>
  );
}
