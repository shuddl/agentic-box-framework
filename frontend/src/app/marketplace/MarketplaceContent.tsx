'use client';

/**
 * Agent Marketplace — browse, search, and install capability agents.
 *
 * Design: Swiss International x Neo-Brutalism
 *   - bg: var(--bg-primary) canvas off-white
 *   - accent: var(--accent) muted red
 *   - borders: 2px structural, no rounding
 *   - typography: font-mono uppercase tracking labels
 *
 * Assumptions:
 *   - The page fetches listings client-side on mount. No SSR needed because
 *     the backend is a Cloudflare Worker (not collocated with Next.js edge).
 *   - Category filtering is done server-side via query param; search filtering
 *     is done client-side for instant feedback (listings are small, <100 rows).
 *   - "Featured" agents are returned first by the backend (ORDER BY is_featured DESC).
 *     The page renders them in a dedicated section only when showing all categories.
 *   - Install requires a Clerk session. If not signed in, clicking Install shows
 *     a brief "Sign in to install" inline message instead of silently failing.
 *   - Loading skeleton shows 6 pulse cards matching the expected grid density.
 *
 * Observability:
 *   - console.log('[marketplace] page loaded, listings=N') emitted after fetch.
 */

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '@clerk/clerk-react';
import TopBar from '@/components/builder/TopBar';
import {
  listListings,
  installListing,
  getUserInstalls,
  MarketplaceApiError,
  type MarketplaceListing,
  type MarketplaceCategory,
} from '@features/marketplace/frontend';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

type Tab = 'all' | MarketplaceCategory;

const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'build', label: 'Build' },
  { id: 'grow', label: 'Grow' },
  { id: 'operate', label: 'Operate' },
  { id: 'utility', label: 'Utility' },
];

// How many items to load per page
const PAGE_SIZE = 24;

// ---------------------------------------------------------------------------
// Skeleton card
// ---------------------------------------------------------------------------

function SkeletonCard() {
  return (
    <div className="flex flex-col gap-3 border-2 border-[var(--border)] bg-[var(--bg-secondary)] p-4 animate-shimmer">
      <div className="flex items-start gap-3">
        <div className="h-7 w-7 shrink-0 bg-[var(--border)]" />
        <div className="flex-1 flex flex-col gap-2">
          <div className="h-3 w-2/3 bg-[var(--border)]" />
          <div className="h-2.5 w-full bg-[var(--border)]" />
          <div className="h-2.5 w-3/4 bg-[var(--border)]" />
        </div>
      </div>
      <div className="flex gap-2">
        <div className="h-4 w-12 bg-[var(--border)]" />
        <div className="h-4 w-8 bg-[var(--border)]" />
      </div>
      <div className="flex justify-between items-center mt-auto pt-1">
        <div className="h-2.5 w-16 bg-[var(--border)]" />
        <div className="h-6 w-14 bg-[var(--border)]" />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Inline MarketplaceCard (inlined to avoid @features alias issues at runtime)
// ---------------------------------------------------------------------------

type PriceType = 'free' | 'per_use' | 'subscription';

const CATEGORY_STYLES: Record<MarketplaceCategory, { label: string; classes: string }> = {
  build: { label: 'Build', classes: 'bg-blue-100 text-blue-800 border-blue-200' },
  grow: { label: 'Grow', classes: 'bg-green-100 text-green-800 border-green-200' },
  operate: { label: 'Operate', classes: 'bg-orange-100 text-orange-800 border-orange-200' },
  utility: { label: 'Utility', classes: 'bg-gray-100 text-gray-700 border-gray-200' },
};

function formatInstallCount(count: number): string {
  if (count >= 1000) return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(count);
}

function formatPrice(priceType: PriceType, priceCents: number): string {
  if (priceType === 'free' || priceCents === 0) return 'Free';
  const dollars = (priceCents / 100).toFixed(2).replace(/\.00$/, '');
  if (priceType === 'per_use') return `$${dollars}/use`;
  if (priceType === 'subscription') return `$${dollars}/mo`;
  return `$${dollars}`;
}

interface CardProps {
  listing: MarketplaceListing;
  isInstalled: boolean;
  onInstall: (id: string) => Promise<void>;
  isSignedIn: boolean;
}

function ListingCard({ listing, isInstalled, onInstall, isSignedIn }: CardProps) {
  const [installed, setInstalled] = useState(isInstalled);
  const [installing, setInstalling] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);

  // Sync if parent re-renders with updated isInstalled
  useEffect(() => {
    setInstalled(isInstalled);
  }, [isInstalled]);

  const handleInstall = async () => {
    if (installing || installed) return;

    if (!isSignedIn) {
      setCardError('Sign in to install');
      setTimeout(() => setCardError(null), 3000);
      return;
    }

    setInstalling(true);
    setCardError(null);
    setInstalled(true); // optimistic

    try {
      await onInstall(listing.id);
    } catch {
      setInstalled(false);
      setCardError('Install failed. Try again.');
    } finally {
      setInstalling(false);
    }
  };

  const catStyle = CATEGORY_STYLES[listing.category] ?? CATEGORY_STYLES.utility;
  const priceLabel = formatPrice(listing.priceType as PriceType, listing.priceCents);

  return (
    <article
      className="
        flex flex-col gap-3 border-2 border-[var(--border)]
        bg-[var(--bg-secondary)] p-4
        transition-colors hover:border-[var(--border-hover)] hover:bg-[var(--surface-hover)]
      "
      aria-label={`${listing.name} — ${listing.tagline}`}
    >
      {/* Icon + name */}
      <div className="flex items-start gap-3">
        <span className="text-2xl leading-none shrink-0 mt-0.5" role="img" aria-hidden>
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

      {/* Badges */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className={`inline-flex items-center border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.15em] ${catStyle.classes}`}>
          {catStyle.label}
        </span>
        <span className="inline-flex items-center border border-[var(--border)] px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)] bg-[var(--surface)]">
          {priceLabel}
        </span>
      </div>

      {/* Footer */}
      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
        <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">
          {formatInstallCount(listing.installCount)} installs
        </span>
        <button
          type="button"
          onClick={handleInstall}
          disabled={installing || installed}
          className={`
            border px-3 py-1 font-mono text-[9px] uppercase tracking-[0.15em]
            transition-all active:scale-95
            ${installed
              ? 'border-[var(--success)] text-[var(--success)] bg-[var(--success-soft)] cursor-default'
              : 'border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-40 disabled:cursor-not-allowed'
            }
          `}
          aria-label={installed ? `${listing.name} installed` : `Install ${listing.name}`}
        >
          {installed ? 'Installed' : installing ? '...' : 'Install'}
        </button>
      </div>

      {cardError && (
        <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--error)] mt-1" role="alert">
          {cardError}
        </p>
      )}
    </article>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

const clerkEnabled = process.env.NEXT_PUBLIC_ENABLE_CLERK_AUTH === 'true';

export default function MarketplacePage() {
  if (clerkEnabled) {
    return <MarketplacePageWithClerk />;
  }
  return <MarketplacePageContent isSignedIn={true} getToken={undefined} />;
}

function MarketplacePageWithClerk() {
  const { isSignedIn: clerkIsSignedIn, getToken } = useAuth();
  return <MarketplacePageContent isSignedIn={clerkIsSignedIn ?? false} getToken={getToken} />;
}

function MarketplacePageContent({
  isSignedIn,
  getToken,
}: {
  isSignedIn: boolean;
  getToken?: () => Promise<string | null>;
}) {
  const [activeTab, setActiveTab] = useState<Tab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [total, setTotal] = useState(0);
  const [installedIds, setInstalledIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Fetch listings when tab changes (search is client-side filtered)
  useEffect(() => {
    let cancelled = false;

    setLoading(true);
    setFetchError(null);

    const doFetch = async () => {
      try {
        const result = await listListings(
          { category: activeTab === 'all' ? undefined : activeTab, limit: PAGE_SIZE, offset: 0 },
          clerkEnabled && getToken ? (() => getToken()) : undefined
        );
        if (cancelled) return;
        setListings(result.listings);
        setTotal(result.total);
        console.log(`[marketplace] page loaded, listings=${result.listings.length}`);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof MarketplaceApiError) {
          setFetchError(`Failed to load agents (${err.status}). Please try again.`);
        } else {
          setFetchError('Failed to load agents. Check your connection and try again.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    doFetch();
    return () => { cancelled = true; };
  }, [activeTab, getToken]);

  // Fetch installed agent IDs when signed in
  useEffect(() => {
    if (!isSignedIn || !clerkEnabled || !getToken) return;
    let cancelled = false;

    const doFetch = async () => {
      try {
        const installs = await getUserInstalls(() => getToken());
        if (cancelled) return;
        setInstalledIds(new Set(installs.map((l) => l.id)));
      } catch {
        // Non-fatal — installed state just won't be pre-populated
      }
    };

    doFetch();
    return () => { cancelled = true; };
  }, [isSignedIn, getToken]);

  // Client-side search filtering
  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return listings;
    return listings.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.tagline.toLowerCase().includes(q) ||
        l.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [listings, searchQuery]);

  // Split into featured (only on "all" tab with no search) and rest
  const featured = useMemo(() => {
    if (activeTab !== 'all' || searchQuery.trim()) return [];
    return filteredListings.filter((l) => l.isFeatured);
  }, [filteredListings, activeTab, searchQuery]);

  const allResults = useMemo(() => {
    if (activeTab !== 'all' || searchQuery.trim()) return filteredListings;
    return filteredListings.filter((l) => !l.isFeatured);
  }, [filteredListings, activeTab, searchQuery]);

  const handleInstall = useCallback(async (id: string) => {
    if (!getToken) throw new Error('Not authenticated');
    await installListing(id, () => getToken());
    setInstalledIds((prev) => new Set(Array.from(prev).concat(id)));
  }, [getToken]);

  return (
    <div className="flex h-screen flex-col">
      <TopBar clerkEnabled={clerkEnabled} />

      <main className="flex flex-1 flex-col overflow-y-auto bg-[var(--bg-primary)] px-4 pt-8 sm:px-6 md:px-8">
        {/* Header */}
        <section className="w-full max-w-6xl mx-auto mb-8">
          <span className="type-accent-label block mb-3">AgentBox</span>
          <h1 className="type-headline text-[clamp(1.75rem,5vw,3.5rem)] text-[var(--text-primary)] mb-2">
            Agent Marketplace
          </h1>
          <div className="h-0.5 w-12 bg-[var(--accent)] mb-4" />
          <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-[var(--text-secondary)] max-w-lg">
            Browse and install capability agents to power your builds, growth experiments, and operations.
          </p>
        </section>

        {/* Controls: tabs + search */}
        <section className="w-full max-w-6xl mx-auto mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          {/* Category tabs */}
          <div className="flex items-center gap-0 border-2 border-[var(--border)] divide-x-2 divide-[var(--border)] overflow-x-auto">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`
                  px-4 py-2 font-mono text-[10px] uppercase tracking-[0.15em]
                  transition-colors shrink-0
                  ${activeTab === tab.id
                    ? 'bg-[var(--text-primary)] text-[var(--bg-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]'
                  }
                `}
                aria-pressed={activeTab === tab.id}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="relative flex items-center">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search agents..."
              className="
                w-full sm:w-64 border-2 border-[var(--border)] bg-[var(--bg-secondary)]
                px-3 py-2 pr-8
                font-mono text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]
                focus:outline-none focus:border-[var(--border-hover)]
              "
              aria-label="Search agents"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                aria-label="Clear search"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
                </svg>
              </button>
            )}
          </div>
        </section>

        {/* Content */}
        <div className="w-full max-w-6xl mx-auto pb-12">
          {/* Error state */}
          {fetchError && !loading && (
            <div className="border-2 border-[var(--error)] bg-[var(--error-soft)] px-4 py-3 mb-6">
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--error)]">
                {fetchError}
              </span>
            </div>
          )}

          {/* Loading skeleton */}
          {loading && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <SkeletonCard key={i} />
              ))}
            </div>
          )}

          {/* Featured section — only on "All" tab with no search */}
          {!loading && !fetchError && featured.length > 0 && (
            <section className="mb-10">
              <div className="mb-5 flex items-center gap-4">
                <span className="type-mono-label">Featured agents</span>
                <div className="flex-1 h-px bg-[var(--border)]" />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {featured.map((listing) => (
                  <ListingCard
                    key={listing.id}
                    listing={listing}
                    isInstalled={installedIds.has(listing.id)}
                    onInstall={handleInstall}
                    isSignedIn={isSignedIn}
                  />
                ))}
              </div>
            </section>
          )}

          {/* All / category results */}
          {!loading && !fetchError && (
            <section>
              {/* Section header for "all" tab when there are both featured and non-featured */}
              {activeTab === 'all' && !searchQuery.trim() && allResults.length > 0 && (
                <div className="mb-5 flex items-center gap-4">
                  <span className="type-mono-label">All agents</span>
                  <div className="flex-1 h-px bg-[var(--border)]" />
                  <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">
                    {total} total
                  </span>
                </div>
              )}

              {/* Category header */}
              {activeTab !== 'all' && (
                <div className="mb-5 flex items-center gap-4">
                  <span className="type-mono-label">{activeTab} agents</span>
                  <div className="flex-1 h-px bg-[var(--border)]" />
                  <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">
                    {filteredListings.length} results
                  </span>
                </div>
              )}

              {/* Search results header */}
              {searchQuery.trim() && (
                <div className="mb-5 flex items-center gap-4">
                  <span className="type-mono-label">
                    Search: &quot;{searchQuery.trim()}&quot;
                  </span>
                  <div className="flex-1 h-px bg-[var(--border)]" />
                  <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">
                    {filteredListings.length} results
                  </span>
                </div>
              )}

              {allResults.length > 0 ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {allResults.map((listing) => (
                    <ListingCard
                      key={listing.id}
                      listing={listing}
                      isInstalled={installedIds.has(listing.id)}
                      onInstall={handleInstall}
                      isSignedIn={isSignedIn}
                    />
                  ))}
                </div>
              ) : (
                !featured.length && (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <span className="text-4xl mb-4" role="img" aria-hidden>🔍</span>
                    <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--text-tertiary)] mb-2">
                      No agents found
                    </p>
                    {searchQuery.trim() && (
                      <p className="font-mono text-[10px] text-[var(--text-tertiary)]">
                        Try a different search term or clear the filter.
                      </p>
                    )}
                    {searchQuery.trim() && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="mt-4 border border-[var(--border)] px-4 py-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        Clear search
                      </button>
                    )}
                  </div>
                )
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
