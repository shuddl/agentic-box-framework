'use client';

/**
 * MarketplaceCard — single agent capability card for the marketplace grid.
 *
 * Design system: Swiss International x Neo-Brutalism
 *   - bg: var(--bg-secondary) / var(--surface)
 *   - borders: 2px var(--border), hover shifts to var(--border-hover)
 *   - accent: var(--accent) (#C4463A red)
 *   - typography: font-mono uppercase tracking labels
 *
 * Assumptions:
 *   - Install is optimistic: the button switches to "Installed" immediately on
 *     click and rolls back only if the API call throws.
 *   - priceCents=0 with priceType='free' always renders "Free".
 *   - install_count is formatted as "1.2k" for values >= 1000.
 *   - onInstall callback is optional; if absent the Install button is disabled.
 */

import { useState } from 'react';
import type { MarketplaceListing, MarketplaceCategory } from '../shared/types';

// ---------------------------------------------------------------------------
// Category badge config
// ---------------------------------------------------------------------------

const CATEGORY_STYLES: Record<MarketplaceCategory, { label: string; classes: string }> = {
  build: {
    label: 'Build',
    classes: 'bg-blue-100 text-blue-800 border-blue-200',
  },
  grow: {
    label: 'Grow',
    classes: 'bg-green-100 text-green-800 border-green-200',
  },
  operate: {
    label: 'Operate',
    classes: 'bg-orange-100 text-orange-800 border-orange-200',
  },
  utility: {
    label: 'Utility',
    classes: 'bg-gray-100 text-gray-700 border-gray-200',
  },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatInstallCount(count: number): string {
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(count);
}

function formatPrice(priceType: string, priceCents: number): string {
  if (priceType === 'free' || priceCents === 0) return 'Free';
  const dollars = (priceCents / 100).toFixed(2).replace(/\.00$/, '');
  if (priceType === 'per_use') return `$${dollars}/use`;
  if (priceType === 'subscription') return `$${dollars}/mo`;
  return `$${dollars}`;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface MarketplaceCardProps {
  listing: MarketplaceListing;
  /** Whether the current user has already installed this listing */
  isInstalled?: boolean;
  /** Called when user clicks Install; should return a promise */
  onInstall?: (id: string) => Promise<void>;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function MarketplaceCard({ listing, isInstalled = false, onInstall }: MarketplaceCardProps) {
  const [installed, setInstalled] = useState(isInstalled);
  const [installing, setInstalling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const categoryStyle = CATEGORY_STYLES[listing.category] ?? CATEGORY_STYLES.utility;
  const priceLabel = formatPrice(listing.priceType, listing.priceCents);
  const installLabel = formatInstallCount(listing.installCount);

  const handleInstall = async () => {
    if (installing || installed || !onInstall) return;
    setInstalling(true);
    setError(null);

    // Optimistic update
    setInstalled(true);

    try {
      await onInstall(listing.id);
    } catch {
      // Rollback on failure
      setInstalled(false);
      setError('Install failed. Try again.');
    } finally {
      setInstalling(false);
    }
  };

  return (
    <article
      className="
        flex flex-col gap-3 border-2 border-[var(--border)] bg-[var(--bg-secondary)]
        p-4 transition-colors hover:border-[var(--border-hover)]
        hover:bg-[var(--surface-hover)]
      "
      aria-label={`${listing.name} — ${listing.tagline}`}
    >
      {/* Icon + Name row */}
      <div className="flex items-start gap-3">
        <span
          className="text-2xl leading-none shrink-0 mt-0.5"
          role="img"
          aria-label={`${listing.name} icon`}
        >
          {listing.iconEmoji}
        </span>
        <div className="flex-1 min-w-0">
          <h3 className="font-mono text-[13px] font-semibold text-[var(--text-primary)] leading-snug truncate">
            {listing.name}
          </h3>
          <p className="font-mono text-[11px] text-[var(--text-secondary)] leading-snug mt-0.5 line-clamp-2">
            {listing.tagline}
          </p>
        </div>
      </div>

      {/* Category + Price badges */}
      <div className="flex items-center gap-2 flex-wrap">
        <span
          className={`
            inline-flex items-center border px-2 py-0.5
            font-mono text-[9px] uppercase tracking-[0.15em]
            ${categoryStyle.classes}
          `}
        >
          {categoryStyle.label}
        </span>
        <span
          className="
            inline-flex items-center border border-[var(--border)]
            px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.15em]
            text-[var(--text-tertiary)] bg-[var(--surface)]
          "
        >
          {priceLabel}
        </span>
      </div>

      {/* Footer: install count + action button */}
      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
        <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">
          {installLabel} installs
        </span>

        <button
          type="button"
          onClick={handleInstall}
          disabled={installing || installed || !onInstall}
          className={`
            border px-3 py-1 font-mono text-[9px] uppercase tracking-[0.15em]
            transition-all active:scale-95
            ${
              installed
                ? 'border-[var(--success)] text-[var(--success)] bg-[var(--success-soft)] cursor-default'
                : 'border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-40 disabled:cursor-not-allowed'
            }
          `}
          aria-label={installed ? `${listing.name} installed` : `Install ${listing.name}`}
        >
          {installed ? 'Installed' : installing ? 'Installing...' : 'Install'}
        </button>
      </div>

      {/* Inline error */}
      {error && (
        <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--error)] mt-1" role="alert">
          {error}
        </p>
      )}
    </article>
  );
}

export default MarketplaceCard;
