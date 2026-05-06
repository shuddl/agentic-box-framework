export const runtime = 'edge';

import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg-primary,#0a0a0a)]">
      <div className="text-center max-w-sm">
        <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary,#666)] mb-3">
          Page not found
        </p>
        <h1 className="text-6xl font-bold text-[var(--text-primary,#fff)] mb-4">404</h1>
        <p className="text-sm text-[var(--text-secondary,#999)] mb-8">
          This page doesn&apos;t exist or has been moved.
        </p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.15em] border border-[var(--border,#333)] px-4 py-2 text-[var(--text-primary,#fff)] hover:bg-[var(--bg-hover,#1a1a1a)] transition-colors"
        >
          Back to dashboard
        </Link>
      </div>
    </main>
  );
}
