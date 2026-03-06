'use client';

import { useStore } from '@/store';

interface PostBuildCalloutProps {
  taskId: string;
  previewUrl?: string | null;
}

export default function PostBuildCallout({ previewUrl }: Pick<PostBuildCalloutProps, 'previewUrl'>) {
  const setActiveModule = useStore((s) => s.setActiveModule);

  return (
    <div className="animate-message-enter flex justify-start w-full">
      <div className="w-full max-w-[520px] border-2 border-[var(--accent)] bg-[var(--accent-soft)] overflow-hidden">
        <div className="flex items-center gap-2 border-b-2 border-[var(--accent)]/40 px-4 py-3">
          <div className="h-2 w-2 bg-[var(--accent)]" />
          <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--accent)]">
            Build complete
          </span>
        </div>
        <div className="p-4 space-y-3">
          <p className="font-mono text-[11px] text-[var(--text-secondary)]">
            Your app is live in the preview. What would you like to do next?
          </p>
          <div className="flex flex-col gap-2">
            {previewUrl && (
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-primary)] transition-all hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)] active:scale-[0.98]"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M3 7L7 3M7 3H4M7 3v3" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
                </svg>
                Open your app
              </a>
            )}
            <button
              onClick={() => setActiveModule('growth_lab')}
              className="flex items-center gap-2 border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-primary)] transition-all hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)] active:scale-[0.98] text-left"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="M1 9L5 2l4 7H1z" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
              </svg>
              Get users — run growth experiments
            </button>
            <button
              onClick={() => setActiveModule('deploy_operate')}
              className="flex items-center gap-2 border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-primary)] transition-all hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)] active:scale-[0.98] text-left"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <rect x="0.5" y="0.5" width="9" height="9" stroke="currentColor" strokeWidth="1" />
                <path d="M0.5 3.5h9M3.5 3.5v6" stroke="currentColor" strokeWidth="1" />
              </svg>
              Set up monitoring and runbooks
            </button>
            <button
              onClick={() => navigator.clipboard.writeText(previewUrl ?? window.location.href).catch(() => {})}
              className="flex items-center gap-2 border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-[0.98] text-left"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <rect x="1" y="2" width="6" height="7" stroke="currentColor" strokeWidth="1" />
                <path d="M3 2V1h6v7H8" stroke="currentColor" strokeWidth="1" />
              </svg>
              Copy app link
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
