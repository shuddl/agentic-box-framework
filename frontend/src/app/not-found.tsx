import Link from 'next/link';

export const runtime = 'edge';

export default function NotFound() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg-primary)]">
      <div className="text-center max-w-md">
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--accent)] mb-3">
          Page not found
        </p>
        <h1 className="display-face text-5xl text-[var(--text-primary)]">404</h1>
        <p className="text-sm text-[var(--text-tertiary)] mt-4 leading-relaxed">
          The page you&apos;re looking for doesn&apos;t exist or has been moved.
        </p>
        <Link
          href="/"
          className="inline-block mt-6 border border-[var(--border)] px-4 py-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
        >
          Back to home
        </Link>
      </div>
    </main>
  );
}
