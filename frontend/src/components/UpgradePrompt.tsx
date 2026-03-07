'use client';

// UpgradePrompt — shown when a 403 upgrade_required or build_limit_reached
// response is returned from the backend.
//
// Usage:
//   import UpgradePrompt from '@/components/UpgradePrompt';
//   <UpgradePrompt feature="Custom domains" minPlan="Pro" />

import Link from 'next/link';

interface Props {
  /** Human-readable name of the locked feature, e.g. "Custom domains" */
  feature: string;
  /** Human-readable minimum plan name, e.g. "Pro" */
  minPlan: string;
  /** Optional extra message shown below the main copy */
  detail?: string;
}

export default function UpgradePrompt({ feature, minPlan, detail }: Props) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 p-8 text-center">
      {/* Lock icon — intentionally simple SVG, no emoji per project rules */}
      <div className="flex h-12 w-12 items-center justify-center border border-[var(--border)] text-[var(--text-muted)]">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
          <rect x="3" y="9" width="14" height="10" rx="1" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M6 9V6a4 4 0 018 0v3"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="square"
          />
          <circle cx="10" cy="14" r="1.5" fill="currentColor" />
        </svg>
      </div>

      <div>
        <h3 className="text-base font-semibold text-[var(--text-primary)] mb-1">
          {feature} requires {minPlan}
        </h3>
        <p className="text-sm text-[var(--text-muted)]">
          Upgrade your plan to unlock this feature.
        </p>
        {detail && (
          <p className="mt-1 text-xs text-[var(--text-muted)]">{detail}</p>
        )}
      </div>

      <Link
        href="/billing"
        className="px-4 py-2 rounded font-mono text-[11px] uppercase tracking-[0.15em] bg-[#22c55e] text-black font-medium hover:bg-[#16a34a] transition-colors active:scale-95"
      >
        View plans
      </Link>
    </div>
  );
}
