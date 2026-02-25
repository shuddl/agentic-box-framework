'use client';

interface SlideSpec {
  index: number;
  slideType: string;
  headline: string;
  lintStatus: 'pass' | 'warn' | 'needs_work';
}

interface SlidePanelProps {
  slides: SlideSpec[];
  activeIndex: number;
  onSelect: (index: number) => void;
}

const LINT_ICONS: Record<string, string> = {
  pass: '\u2713',
  warn: '!',
  needs_work: '\u2717',
};

const LINT_COLORS: Record<string, string> = {
  pass: 'text-[var(--success)]',
  warn: 'text-[var(--warning)]',
  needs_work: 'text-[var(--error)]',
};

export default function SlidePanel({ slides, activeIndex, onSelect }: SlidePanelProps) {
  return (
    <div className="flex flex-col gap-1 overflow-y-auto py-2">
      {slides.map((s) => (
        <button
          key={s.index}
          onClick={() => onSelect(s.index)}
          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
            s.index === activeIndex
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <span className="w-6 text-right text-[10px] text-[var(--text-tertiary)]">
            {String(s.index + 1).padStart(2, '0')}
          </span>
          <span className="flex-1 truncate text-xs">{s.slideType.replace('_', ' ')}</span>
          <span className={`text-xs ${LINT_COLORS[s.lintStatus]}`}>
            {LINT_ICONS[s.lintStatus]}
          </span>
        </button>
      ))}
      <button className="mt-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-tertiary)] hover:bg-[var(--bg-tertiary)]">
        + Add slide
      </button>
    </div>
  );
}
