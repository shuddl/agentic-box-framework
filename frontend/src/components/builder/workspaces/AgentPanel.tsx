'use client';

interface AgentPanelProps {
  lintStatus: 'pass' | 'warn' | 'needs_work';
  lintIssues: string[];
  onAction: (action: string) => void;
}

const ACTIONS = [
  { id: 'rewrite_headline', label: 'Rewrite headline' },
  { id: 'reduce_text', label: 'Reduce text density' },
  { id: 'add_proof', label: 'Add proof / data' },
  { id: 'add_chart', label: 'Add chart' },
  { id: 'add_citation', label: 'Add citation' },
  { id: 'change_layout', label: 'Change layout' },
];

export default function AgentPanel({ lintStatus, lintIssues, onAction }: AgentPanelProps) {
  return (
    <div className="flex flex-col gap-4 overflow-y-auto py-2">
      <div>
        <span className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)]">Fix this slide</span>
        <div className="mt-2 flex flex-col gap-1">
          {ACTIONS.map(a => (
            <button
              key={a.id}
              onClick={() => onAction(a.id)}
              className="rounded-lg px-3 py-1.5 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)]">
          Slide status: {lintStatus === 'pass' ? '\u2713' : lintStatus === 'warn' ? '\u26A0' : '\u2717'}
        </span>
        {lintIssues.length > 0 && (
          <div className="mt-1 flex flex-col gap-1">
            {lintIssues.map((issue, i) => (
              <p key={i} className="text-[10px] text-[var(--warning)]">{issue}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
