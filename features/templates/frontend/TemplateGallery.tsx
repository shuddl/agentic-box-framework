/**
 * TemplateGallery — minimal frontend surface for the templates feature.
 *
 * This component fetches templates from the API (backed by D1 seed data)
 * and renders them in a filterable grid. It reuses the existing
 * onboarding template card patterns.
 *
 * Assumptions:
 * - API base URL comes from import.meta.env.VITE_API_URL or defaults to ''.
 * - The component is embedded inside the existing app shell; it does not
 *   render its own layout chrome.
 * - Category filter is client-side for now (single API call fetches all).
 */

import { useState, useEffect } from 'react';
import type { Template, TemplateCategory } from '../shared/types';

const API_BASE = (typeof globalThis !== 'undefined' && (globalThis as Record<string, unknown>).__VITE_API_URL as string) || '';

const CATEGORY_LABELS: Record<TemplateCategory | 'all', string> = {
  all: 'All',
  booking: 'Booking',
  client: 'Client Portals',
  business: 'Business Tools',
  service: 'Service Industry',
  marketing: 'Marketing',
  operations: 'Operations',
};

function formatUsageCount(count: number): string {
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(count);
}

export function TemplateGallery({ onSelect }: { onSelect?: (template: Template) => void }) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<TemplateCategory | 'all'>('all');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        setLoading(true);
        const res = await fetch(`${API_BASE}/api/templates?type=project`);
        if (!res.ok) throw new Error(`Failed to load templates (${res.status})`);
        const data = await res.json();
        if (!cancelled) {
          setTemplates(data.templates ?? []);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load templates');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  const filtered =
    activeCategory === 'all'
      ? templates
      : templates.filter((t) => t.category === activeCategory);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-gray-500">
        Loading templates...
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center py-12 text-red-400">
        {error}
      </div>
    );
  }

  if (templates.length === 0) {
    return (
      <div className="flex items-center justify-center py-12 text-gray-500">
        No templates available yet.
      </div>
    );
  }

  return (
    <div>
      {/* Category filter */}
      <div className="flex gap-2 mb-6 flex-wrap">
        {(Object.keys(CATEGORY_LABELS) as (TemplateCategory | 'all')[]).map((cat) => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`px-3 py-1 rounded-full text-sm transition-colors ${
              activeCategory === cat
                ? 'bg-green-600 text-white'
                : 'bg-[#1a1a1a] text-gray-400 hover:text-white'
            }`}
          >
            {CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      {/* Template grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((template) => (
          <button
            key={template.id}
            onClick={() => onSelect?.(template)}
            className="text-left bg-[#111] border border-[#222] rounded-xl p-4 hover:border-green-600/50 transition-colors group"
          >
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xl">{template.iconEmoji}</span>
              <h3 className="font-medium text-white group-hover:text-green-400 transition-colors">
                {template.name}
              </h3>
            </div>
            <p className="text-sm text-gray-400 mb-3">{template.tagline}</p>
            <div className="flex items-center gap-3 text-xs text-gray-500">
              <span className="capitalize">{template.difficulty}</span>
              <span>~{template.estimatedMinutes} min</span>
              <span>{formatUsageCount(template.usageCount)} uses</span>
            </div>
          </button>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="text-center py-8 text-gray-500">
          No templates in this category.
        </div>
      )}
    </div>
  );
}

export default TemplateGallery;
