'use client';

import { useTemplates, type Template } from '@/lib/hooks/useTemplates';
import { useState } from 'react';

export function TemplateBrowser() {
  const [templateType, setTemplateType] = useState<'project' | 'task' | undefined>();
  const { templates, isLoading, error } = useTemplates(templateType);
  const [searchTerm, setSearchTerm] = useState('');

  const filteredTemplates = templates.filter((template: Template) =>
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
        <select
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            setTemplateType(e.target.value ? (e.target.value as 'project' | 'task') : undefined)
          }
          className="px-3 py-2 text-sm rounded border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
        >
          <option value="">All types</option>
          <option value="project">Projects</option>
          <option value="task">Tasks</option>
        </select>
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
          {filteredTemplates.map((template: Template) => (
            <div
              key={template.id}
              className="border border-[var(--border)] rounded-lg p-4 hover:border-[var(--accent)] transition-colors cursor-pointer"
            >
              <div className="flex justify-between items-start mb-1">
                <span className="text-sm font-medium text-[var(--text-primary)]">
                  {template.icon_emoji ?? ''} {template.name}
                </span>
                <span className="text-[10px] text-[var(--text-tertiary)]">{template.category}</span>
              </div>
              {template.tagline && (
                <p className="text-xs text-[var(--text-secondary)] mb-2">{template.tagline}</p>
              )}
              <p className="text-xs text-[var(--text-tertiary)] line-clamp-3">{template.description}</p>
              <div className="flex justify-between items-center mt-3 pt-2 border-t border-[var(--border)]">
                {template.difficulty && (
                  <span className="text-[10px] text-[var(--text-tertiary)]">{template.difficulty}</span>
                )}
                <span className="text-[10px] text-[var(--text-tertiary)]">{template.usage_count} uses</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
