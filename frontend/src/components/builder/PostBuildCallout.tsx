'use client';

import { useState } from 'react';
import { useStore } from '@/store';
import { createAddonCheckout } from '@/lib/api';

interface PostBuildCalloutProps {
  taskId?: string;
  previewUrl?: string | null;
  /** Show the optional analytics add-on card (rendered when PLAUSIBLE_DOMAIN is set server-side) */
  showAnalyticsCard?: boolean;
}

interface AddOnCard {
  id: string;
  headline: string;
  subhead: string;
  price: string;
  cta: string;
}

const ADD_ON_CARDS: AddOnCard[] = [
  {
    id: 'custom-domain',
    headline: 'Custom domain',
    subhead: 'Launch at yourbrand.com instead of the preview URL.',
    price: '$19',
    cta: 'Connect domain',
  },
  {
    id: 'real-database',
    headline: 'Save your data',
    subhead: 'Your data lives in your browser right now — upgrade to keep it permanently.',
    price: '$29',
    cta: 'Upgrade storage',
  },
  {
    id: 'payments',
    headline: 'Accept payments',
    subhead: 'Add a Stripe checkout to your app in 10 minutes.',
    price: '$49',
    cta: 'Add payments',
  },
];

export default function PostBuildCallout({ previewUrl, taskId, showAnalyticsCard }: PostBuildCalloutProps) {
  const setActiveModule = useStore((s) => s.setActiveModule);
  const [clickedAddon, setClickedAddon] = useState<string | null>(null);

  const handleAddonClick = async (addonId: string) => {
    if (!taskId) { setClickedAddon(addonId); return; }
    try {
      const { checkoutUrl } = await createAddonCheckout(
        taskId,
        addonId as 'custom-domain' | 'real-database' | 'payments'
      );
      window.location.href = checkoutUrl;
    } catch {
      // Fallback: show inline placeholder if checkout fails
      setClickedAddon(addonId);
    }
  };

  return (
    <div className="animate-message-enter flex justify-start w-full">
      <div className="w-full max-w-[560px] border-2 border-[var(--accent)] bg-[var(--accent-soft)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-2 border-b-2 border-[var(--accent)]/40 px-4 py-3">
          <div className="h-2 w-2 bg-[var(--accent)]" />
          <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--accent)]">
            Build complete
          </span>
        </div>

        <div className="p-4 space-y-4">
          <p className="font-mono text-[11px] text-[var(--text-secondary)]">
            Your app is live. Here&apos;s how to make it real.
          </p>

          {/* Add-on upsell cards */}
          <div className="flex flex-col gap-2">
            {ADD_ON_CARDS.map((card) => (
              <div
                key={card.id}
                className="flex items-start justify-between gap-3 border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2.5"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-primary)]">
                      {card.headline}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--accent)]">
                      {card.price}
                    </span>
                  </div>
                  <p className="mt-0.5 font-mono text-[9px] text-[var(--text-tertiary)] leading-relaxed">
                    {card.subhead}
                  </p>
                  {clickedAddon === card.id && (
                    <p className="mt-1 font-mono text-[9px] text-[var(--accent)]">
                      Coming soon — we&apos;ll let you know when this is available.
                    </p>
                  )}
                </div>
                <button
                  onClick={() => handleAddonClick(card.id)}
                  className="shrink-0 border border-[var(--border)] px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
                >
                  {card.cta}
                </button>
              </div>
            ))}

            {/* Analytics add-on card — shown when Plausible is configured server-side */}
            {showAnalyticsCard && (
              <div className="flex items-start justify-between gap-3 border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2.5">
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-primary)]">
                      Track your visitors
                    </span>
                    <span className="font-mono text-[10px] text-[var(--accent)]">$9/mo add-on</span>
                  </div>
                  <p className="mt-0.5 font-mono text-[9px] text-[var(--text-tertiary)] leading-relaxed">
                    Privacy-friendly analytics already injected — upgrade to keep your dashboard.
                  </p>
                  {clickedAddon === 'analytics' && (
                    <p className="mt-1 font-mono text-[9px] text-[var(--accent)]">
                      Coming soon — we&apos;ll let you know when this is available.
                    </p>
                  )}
                </div>
                <button
                  onClick={() => setClickedAddon('analytics')}
                  className="shrink-0 border border-[var(--border)] px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
                >
                  Keep analytics
                </button>
              </div>
            )}
          </div>

          {/* Divider */}
          <div className="border-t border-[var(--border)]" />

          {/* Navigation buttons */}
          <div className="flex flex-col gap-1.5">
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
