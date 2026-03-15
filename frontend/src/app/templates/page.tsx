'use client';

/**
 * /templates — full template gallery browse page.
 *
 * Accessible from TopBar nav. Clicking a template navigates to
 * /onboarding?templateId=<id> to start the wizard pre-selected.
 *
 * Assumptions:
 * - Templates are a static hardcoded list (no API call) to avoid round-trip latency.
 * - The D1 `templates` table (migration 030) will back a future dynamic API when
 *   creator-submitted templates are supported.
 * - Search filters client-side (no debounce needed for 10 static items).
 * - All templates and copy target non-technical small business owners (see docs/icp.md).
 */

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  TEMPLATES,
  CATEGORY_LABELS,
  type Template,
  type TemplateCategory,
} from '@/components/onboarding/templates-data';
import TemplateCard from '@/components/onboarding/TemplateCard';
import TopBar from '@/components/builder/TopBar';

const clerkEnabled = process.env.NEXT_PUBLIC_ENABLE_CLERK_AUTH === 'true';

const ALL_CATEGORIES: Array<TemplateCategory | 'all'> = [
  'all',
  'booking',
  'client',
  'business',
  'service',
  'marketing',
  'operations',
];

export default function TemplatesPage() {
  const router = useRouter();
  const [activeCategory, setActiveCategory] = useState<TemplateCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredTemplates = useMemo<Template[]>(() => {
    let results = TEMPLATES;

    if (activeCategory !== 'all') {
      results = results.filter((t) => t.category === activeCategory);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      results = results.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.tagline.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q),
      );
    }

    return results;
  }, [activeCategory, searchQuery]);

  const handleSelectTemplate = (template: Template) => {
    router.push(`/onboarding?templateId=${template.id}`);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#0a0a0a]">
      <TopBar clerkEnabled={clerkEnabled} />

      <main className="flex flex-1 flex-col items-center px-4 py-12 sm:px-6 md:px-8">
        <div className="w-full max-w-4xl flex flex-col gap-10">

          {/* Header */}
          <div className="flex flex-col gap-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#22c55e]">
              Templates
            </span>
            <h1 className="font-mono text-[clamp(1.5rem,5vw,3rem)] font-bold text-[var(--text-primary)] leading-tight">
              Start from a template
            </h1>
            <p className="font-mono text-[12px] text-[var(--text-secondary)] max-w-md">
              Pick a starting point for your business. Each template builds a complete
              project with tools and AI assistants — ready in minutes.
            </p>
          </div>

          {/* Search */}
          <div className="relative">
            <svg
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]"
              width="13"
              height="13"
              viewBox="0 0 13 13"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="5.5" cy="5.5" r="4" stroke="currentColor" strokeWidth="1.2" />
              <path d="M9 9l3 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="square" />
            </svg>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by business type..."
              className="
                w-full border border-[var(--border)] bg-[#111] pl-9 pr-4 py-2.5
                font-mono text-[12px] text-[var(--text-primary)] placeholder-[var(--text-tertiary)]
                focus:outline-none focus:border-[#22c55e]/60 transition-colors
              "
              aria-label="Search templates"
            />
          </div>

          {/* Category filter tabs */}
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by category">
            {ALL_CATEGORIES.map((cat) => (
              <button
                key={cat}
                role="tab"
                aria-selected={activeCategory === cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`
                  px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] border transition-all
                  ${activeCategory === cat
                    ? 'border-[#22c55e] bg-[#22c55e]/10 text-[#22c55e]'
                    : 'border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]'
                  }
                `}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          {/* Template grid */}
          {filteredTemplates.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredTemplates.map((template) => (
                <TemplateCard
                  key={template.id}
                  template={template}
                  onClick={handleSelectTemplate}
                />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
                No templates found
              </span>
              <button
                type="button"
                onClick={() => { setSearchQuery(''); setActiveCategory('all'); }}
                className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#22c55e] hover:underline"
              >
                Clear filters
              </button>
            </div>
          )}

          {/* CTA: start from scratch */}
          <div className="border-t border-[var(--border)] pt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1">
              <span className="font-mono text-[12px] font-medium text-[var(--text-primary)]">
                Don&apos;t see your business type?
              </span>
              <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                Just describe what you need in your own words and AgentBox will figure out the rest.
              </span>
            </div>
            <button
              type="button"
              onClick={() => router.push('/')}
              className="
                shrink-0 border border-[var(--border)] px-5 py-2.5
                font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-secondary)]
                transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]
                active:scale-[0.98]
              "
            >
              Describe what you need
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
