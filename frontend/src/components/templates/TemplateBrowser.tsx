'use client';

import { listTemplates, type AppTemplate } from '@/lib/api';
import { useState, useEffect } from 'react';

export function TemplateBrowser() {
  const [templates, setTemplates] = useState<AppTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    listTemplates()
      .then(setTemplates)
      .catch((e) => setError(e))
      .finally(() => setIsLoading(false));
  }, []);

  const filteredTemplates = templates.filter((template) =>
    template.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    template.description.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  return (
    <div className="mx-auto max-w-5xl py-8 px-4">
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">Explore Templates</h1>
      </div>
      <div className="flex gap-4 mb-8">
        <input
          placeholder="Search templates..."
          value={searchTerm}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearchTerm(e.target.value)}
          className="max-w-sm px-3 py-2 text-sm rounded border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent)]"
        />
      </div>

      {isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="border border-[var(--border)] rounded-lg p-4 animate-pulse">
              <div className="h-5 bg-[var(--surface)] rounded w-3/4 mb-2" />
              <div className="h-4 bg-[var(--surface)] rounded w-1/2" />
            </div>
          ))}
        </div>
      )}

      {error && <p className="text-sm text-[var(--error)]">{error.message}</p>}

      {!isLoading && !error && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTemplates.map((template) => (
            <div
              key={template.id}
              className="border border-[var(--border)] rounded-lg p-4 hover:border-[var(--accent)] transition-colors cursor-pointer"
            >
              <div className="flex justify-between items-start mb-1">
                <span className="text-sm font-medium text-[var(--text-primary)]">
                  {template.name}
                </span>
                <span className="text-[10px] text-[var(--text-tertiary)]">{template.category}</span>
              </div>
              <p className="text-xs text-[var(--text-tertiary)] line-clamp-3">{template.description}</p>
              <div className="flex justify-between items-center mt-3 pt-2 border-t border-[var(--border)]">
                <span className="text-[10px] text-[var(--text-tertiary)]">{template.usageCount} uses</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
