'use client';

import { useEffect, useState } from 'react';
import { getTaskAnalytics, type TaskAnalytics } from '@/lib/api';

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
  taskId: string;
  funnelStages: FunnelStage[];
  biggestDropOff: string;
  experiments: Experiment[];
  onLogResult: (expIndex: number, result: string) => void;
}

export default function GrowthWorkspace({
  taskId,
  funnelStages,
  biggestDropOff,
  experiments,
  onLogResult,
}: GrowthWorkspaceProps) {
  const [selectedExp, setSelectedExp] = useState<number>(0);
  const [analytics, setAnalytics] = useState<TaskAnalytics | null>(null);

  useEffect(() => {
    if (!taskId) return;
    getTaskAnalytics(taskId).then(setAnalytics).catch(() => {});
    const iv = setInterval(() => {
      getTaskAnalytics(taskId).then(setAnalytics).catch(() => {});
    }, 60_000);
    return () => clearInterval(iv);
  }, [taskId]);

  const isEmpty = !experiments.length && !funnelStages.length && !analytics?.totalViews;

  if (isEmpty) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4">
        <div className="h-12 w-12 border-2 border-[var(--border)] flex items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="text-[var(--text-tertiary)]">
            <path d="M3 17L10 3l7 14H3z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
            <path d="M10 10v3M10 15v1" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </div>
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
          Growth data will appear once your app is live
        </p>
      </div>
    );
  }

  const maxViews = Math.max(...(analytics?.dailyViews.map((d) => d.views) ?? []), 1);
  const maxDropOff = Math.max(...funnelStages.map((s) => s.dropOffPct), 1);

  return (
    <div className="flex h-full flex-col overflow-y-auto p-4 gap-4">
      {/* Page views sparkline */}
      {analytics && analytics.totalViews > 0 && (
        <div className="border-2 border-[var(--border)] bg-[var(--bg-secondary)] p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
              Page Views (14 days)
            </h3>
            <span className="font-mono text-xs font-medium text-[var(--accent)]">
              {analytics.totalViews.toLocaleString()} total
            </span>
          </div>
          <div className="flex items-end gap-1 h-12">
            {analytics.dailyViews.map((d, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-1 group relative">
                <div
                  className="w-full bg-[var(--accent)] opacity-70 group-hover:opacity-100 transition-opacity"
                  style={{ height: `${Math.max(2, (d.views / maxViews) * 48)}px` }}
                />
                <span className="absolute -top-5 hidden group-hover:block font-mono text-[9px] text-[var(--text-secondary)] whitespace-nowrap bg-[var(--bg-primary)] px-1">
                  {d.day.slice(5)}: {d.views}
                </span>
              </div>
            ))}
          </div>
          {/* Top referrers */}
          {analytics.topReferrers.length > 0 && (
            <div className="mt-3 pt-3 border-t border-[var(--border)]">
              <h4 className="font-mono text-[9px] uppercase tracking-[0.2em] text-[var(--text-tertiary)] mb-2">
                Top Sources
              </h4>
              <div className="flex flex-col gap-1">
                {analytics.topReferrers.slice(0, 4).map((r, i) => (
                  <div key={i} className="flex items-center justify-between">
                    <span className="font-mono text-[10px] text-[var(--text-secondary)] truncate max-w-[70%]">
                      {r.referrer}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--text-tertiary)]">{r.views}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Funnel visualization */}
      {funnelStages.length > 0 && (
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
      )}

      {/* ICE-ranked experiments */}
      {experiments.length > 0 && (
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
      )}
    </div>
  );
}
