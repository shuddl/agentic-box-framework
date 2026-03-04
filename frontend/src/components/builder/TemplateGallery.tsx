'use client';

/**
 * TemplateGallery — browsable, filterable list of public templates.
 *
 * Assumptions:
 * - Templates are fetched from GET /api/templates and are public (no auth required).
 * - "All", "Apps", and "Design" map to the `category` field values 'project' and 'design'.
 * - onSelect receives the template's promptTemplate string so the caller can
 *   populate the chat input or immediately create a new project.
 */

import { useEffect, useState } from 'react';
import { listTemplates, type AppTemplate } from '@/lib/api';

interface Props {
  onSelect: (prompt: string) => void;
}

type FilterCategory = 'all' | 'project' | 'design';

const FILTERS: { key: FilterCategory; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'project', label: 'Apps' },
  { key: 'design', label: 'Design' },
];

export default function TemplateGallery({ onSelect }: Props) {
  const [templates, setTemplates] = useState<AppTemplate[]>([]);
  const [filter, setFilter] = useState<FilterCategory>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listTemplates()
      .then(setTemplates)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const visible =
    filter === 'all' ? templates : templates.filter((t) => t.category === filter);

  return (
    <div className="flex flex-col gap-3">
      {/* Category filter pills */}
      <div className="flex gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`px-3 py-1 text-xs rounded-full border transition-colors ${
              filter === f.key
                ? 'bg-[var(--accent)] text-black border-[var(--accent)]'
                : 'border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-xs text-[var(--text-tertiary)]">Loading templates...</div>
      ) : (
        <div className="grid grid-cols-1 gap-2">
          {visible.map((t) => (
            <button
              key={t.id}
              onClick={() => onSelect(t.promptTemplate)}
              className="text-left p-3 rounded-lg border border-[var(--border)] hover:border-[var(--accent)] transition-colors group"
            >
              <div className="text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                {t.name}
              </div>
              <div className="text-xs text-[var(--text-secondary)] mt-0.5 line-clamp-2">
                {t.description}
              </div>
            </button>
          ))}
          {visible.length === 0 && !loading && (
            <div className="text-xs text-[var(--text-tertiary)]">
              No templates in this category.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
