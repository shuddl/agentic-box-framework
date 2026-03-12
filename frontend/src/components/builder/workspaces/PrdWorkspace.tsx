'use client';

import { useState } from 'react';
import { createGoal } from '@/lib/api';
import { useStore } from '@/store';

interface PrdWorkspaceProps {
  prdMarkdown: string;
  taskId: string;
  evaluatorScores: Record<string, { pass: boolean; issues: string[]; score?: number }>;
}

export default function PrdWorkspace({ prdMarkdown, evaluatorScores }: PrdWorkspaceProps) {
  const [activeSection, setActiveSection] = useState(0);
  const setSelectedProject = useStore((s) => s.setSelectedProject);

  const sections = (prdMarkdown || '').split(/^## /m).filter(Boolean).map(s => {
    const lines = s.split('\n');
    return { title: (lines[0] ?? '').trim(), content: lines.slice(1).join('\n').trim() };
  });

  const handleBuildPrd = async () => {
    const res = await createGoal(
      `Build the product described in this PRD:\n\n${prdMarkdown.slice(0, 4000)}`,
      undefined,
      'build',
    );
    setSelectedProject(res.id);
  };

  return (
    <div className="flex h-full">
      {/* Section nav sidebar */}
      <div className="w-48 shrink-0 border-r border-[var(--border)] bg-[var(--bg-secondary)] overflow-y-auto">
        {sections.map((s, i) => {
          const evalKey = s.title.toLowerCase().replace(/\s+/g, '_');
          const evalResult = evaluatorScores[evalKey];
          return (
            <button
              key={i}
              onClick={() => setActiveSection(i)}
              className={`flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors ${
                i === activeSection
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'
              }`}
            >
              <span className="flex-1 truncate">{s.title}</span>
              {evalResult && (
                <span className={evalResult.pass ? 'text-[var(--success)]' : 'text-[var(--warning)]'}>
                  {evalResult.pass ? '\u2713' : '!'}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Main content */}
      <div className="flex-1 overflow-y-auto p-6">
        {sections[activeSection] && (
          <div className="prose prose-invert max-w-none">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              {sections[activeSection].title}
            </h2>
            <pre className="whitespace-pre-wrap text-sm text-[var(--text-secondary)]">
              {sections[activeSection].content}
            </pre>
          </div>
        )}
      </div>

      {/* Action sidebar */}
      <div className="w-56 shrink-0 border-l border-[var(--border)] bg-[var(--bg-secondary)] p-4">
        <button
          onClick={handleBuildPrd}
          className="w-full rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
        >
          Build this PRD
        </button>
        <p className="mt-2 text-[10px] text-[var(--text-tertiary)]">
          Creates a new build task using this PRD as the specification
        </p>

        <div className="mt-6">
          <span className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)]">Quality</span>
          {Object.entries(evaluatorScores).map(([key, result]) => (
            <div key={key} className="mt-2 flex items-center justify-between text-xs">
              <span className="text-[var(--text-secondary)]">{key.replace(/_/g, ' ')}</span>
              <span className={result.pass ? 'text-[var(--success)]' : 'text-[var(--warning)]'}>
                {result.score !== undefined ? `${result.score}/100` : result.pass ? 'Pass' : 'Fail'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
