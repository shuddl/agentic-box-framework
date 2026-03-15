'use client';

import { FC } from 'react';
import type { Template, TemplateCategory, TemplateDifficulty } from './templates-data';
import { formatUseCount } from './templates-data';

interface TemplateCardProps {
  template: Template;
  onClick: (template: Template) => void;
  selected?: boolean;
}

const CATEGORY_COLORS: Record<TemplateCategory, string> = {
  booking: 'text-blue-400 border-blue-400/30 bg-blue-400/10',
  client: 'text-purple-400 border-purple-400/30 bg-purple-400/10',
  business: 'text-orange-400 border-orange-400/30 bg-orange-400/10',
  service: 'text-cyan-400 border-cyan-400/30 bg-cyan-400/10',
  marketing: 'text-pink-400 border-pink-400/30 bg-pink-400/10',
  operations: 'text-yellow-400 border-yellow-400/30 bg-yellow-400/10',
};

const DIFFICULTY_LABELS: Record<TemplateDifficulty, { label: string; color: string }> = {
  beginner: { label: 'Quick', color: 'text-[#22c55e]' },
  intermediate: { label: 'Standard', color: 'text-yellow-400' },
  advanced: { label: 'Detailed', color: 'text-orange-400' },
};

const TemplateCard: FC<TemplateCardProps> = ({ template, onClick, selected = false }) => {
  const categoryStyle = CATEGORY_COLORS[template.category] ?? 'text-[var(--text-tertiary)] border-[var(--border)] bg-transparent';
  const difficultyInfo = DIFFICULTY_LABELS[template.difficulty];

  return (
    <button
      type="button"
      onClick={() => onClick(template)}
      className={`
        group w-full text-left bg-[#111] border transition-all duration-150
        p-4 flex flex-col gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22c55e]/50
        active:scale-[0.99]
        ${selected
          ? 'border-[#22c55e] shadow-[0_0_0_1px_#22c55e]'
          : 'border-[var(--border)] hover:border-[#22c55e]/40 hover:bg-[#141414]'
        }
      `}
      aria-pressed={selected}
    >
      {/* Icon + name */}
      <div className="flex items-start gap-3">
        <span
          className="text-2xl leading-none shrink-0 mt-0.5"
          role="img"
          aria-label={template.name}
        >
          {template.iconEmoji}
        </span>
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="font-mono text-[13px] font-medium text-[var(--text-primary)] leading-tight truncate">
            {template.name}
          </span>
          <span className="font-mono text-[11px] text-[var(--text-secondary)] leading-snug line-clamp-2">
            {template.tagline}
          </span>
        </div>
      </div>

      {/* Badges row */}
      <div className="flex items-center flex-wrap gap-1.5">
        {/* Category badge */}
        <span
          className={`border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] ${categoryStyle}`}
        >
          {template.category}
        </span>

        {/* Difficulty badge */}
        <span className={`font-mono text-[9px] uppercase tracking-[0.1em] ${difficultyInfo.color}`}>
          {difficultyInfo.label}
        </span>

        {/* Time estimate */}
        <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">
          ~{template.estimatedMinutes} min
        </span>
      </div>

      {/* Use count footer */}
      <div className="flex items-center justify-between mt-auto pt-1 border-t border-[var(--border)]">
        <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">
          {formatUseCount(template.useCount)} businesses
        </span>
        {selected && (
          <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[#22c55e]">
            Selected
          </span>
        )}
        {!selected && (
          <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)] opacity-0 group-hover:opacity-100 transition-opacity">
            Select
          </span>
        )}
      </div>
    </button>
  );
};

export default TemplateCard;
