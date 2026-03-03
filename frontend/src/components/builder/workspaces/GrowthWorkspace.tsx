'use client';

import { useState } from 'react';

interface Experiment {
  title: string;
  hypothesis: string;
  primaryMetric: string;
  targetValue: string;
  baselineValue: string;
  impact: number;
  confidence: number;
  ease: number;
  iceScore: number;
  status: string;
}

interface FunnelStage {
  stage: string;
  value: string;
  dropOffPct: number;
}

interface GrowthWorkspaceProps {
  funnelStages: FunnelStage[];
  biggestDropOff: string;
  experiments: Experiment[];
  onLogResult: (expIndex: number, result: string) => void;
}

export default function GrowthWorkspace({
  funnelStages,
  biggestDropOff,
  experiments,
  onLogResult,
}: GrowthWorkspaceProps) {
  const [selectedExp, setSelectedExp] = useState<number>(0);

  if (!experiments.length && !funnelStages.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4">
        <div className="h-12 w-12 border-2 border-[var(--border)] flex items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="text-[var(--text-tertiary)]">
            <path d="M3 17L10 3l7 14H3z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
            <path d="M10 10v3M10 15v1" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </div>
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
          Growth experiments will appear here
        </p>
      </div>
    );
  }

  const maxDropOff = Math.max(...funnelStages.map((s) => s.dropOffPct), 1);

  return (
    <div className="flex h-full flex-col overflow-y-auto p-4 gap-4">
      {/* Funnel visualization */}
      <div className="border-2 border-[var(--border)] bg-[var(--bg-secondary)] p-4">
        <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)] mb-3">
          Funnel / Biggest drop: {biggestDropOff}
        </h3>
        <div className="flex gap-2">
          {funnelStages.map((s, i) => (
            <div key={i} className="flex-1">
              <div className="font-mono text-[10px] text-[var(--text-secondary)]">{s.stage}</div>
              <div className="text-sm font-medium text-[var(--text-primary)]">{s.value}</div>
              {s.dropOffPct > 0 && (
                <div className="mt-1 h-1 w-full bg-[var(--surface)]">
                  <div
                    className="h-full bg-[var(--error)]"
                    style={{ width: `${(s.dropOffPct / maxDropOff) * 100}%` }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ICE-ranked experiments */}
      <div className="flex-1">
        <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)] mb-3">
          Experiments (ICE ranked)
        </h3>
        <div className="flex flex-col gap-2">
          {experiments.map((exp, i) => (
            <button
              key={i}
              onClick={() => setSelectedExp(i)}
              className={`border-2 p-3 text-left transition-colors ${
                i === selectedExp
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border)] bg-[var(--bg-secondary)] hover:border-[var(--border-hover)]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[var(--text-primary)]">
                  {i + 1}. {exp.title}
                </span>
                <span className="font-mono text-[10px] text-[var(--accent)]">ICE: {exp.iceScore}</span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">{exp.hypothesis}</p>
              <div className="mt-2 flex gap-3 font-mono text-[10px] text-[var(--text-tertiary)]">
                <span>Metric: {exp.primaryMetric}</span>
                <span>
                  Target: {exp.targetValue} (from {exp.baselineValue})
                </span>
              </div>
              <div className="mt-2 flex gap-2">
                <span
                  className={`border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
                    exp.status === 'run_this_week'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : exp.status === 'ready'
                        ? 'border-[var(--success)] bg-[var(--success-soft)] text-[var(--success)]'
                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-tertiary)]'
                  }`}
                >
                  {exp.status.replace(/_/g, ' ')}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
