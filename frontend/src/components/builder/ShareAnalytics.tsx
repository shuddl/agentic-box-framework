'use client';

import { useEffect, useState } from 'react';
import { getShareAnalytics } from '@/lib/api';

interface ShareAnalyticsProps {
  token: string;
}

export default function ShareAnalytics({ token }: ShareAnalyticsProps) {
  const [data, setData] = useState<{
    totalViews: number; uniqueViewers: number; avgCompletion: number;
    forwardedCount: number;
    sectionDwell: Array<{ sectionIndex: number; avgDwellMs: number; viewCount: number }>;
  } | null>(null);

  useEffect(() => {
    getShareAnalytics(token).then(setData).catch(() => {});
  }, [token]);

  if (!data) return <div className="text-xs text-[var(--text-tertiary)]">Loading analytics...</div>;

  const maxDwell = Math.max(...data.sectionDwell.map(s => s.avgDwellMs), 1);

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-tertiary)] p-4">
      <div className="flex gap-4 text-xs text-[var(--text-secondary)]">
        <span>{data.totalViews} views</span>
        <span>{data.uniqueViewers} unique</span>
        <span>{data.avgCompletion}% avg completion</span>
        {data.forwardedCount > 0 && (
          <span className="text-[var(--warning)]">{data.forwardedCount} forwarded</span>
        )}
      </div>

      {data.sectionDwell.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)]">Per-slide dwell</span>
          {data.sectionDwell.map(s => (
            <div key={s.sectionIndex} className="flex items-center gap-2">
              <span className="w-6 text-right text-[10px] text-[var(--text-tertiary)]">{s.sectionIndex + 1}</span>
              <div className="h-2 flex-1 rounded-full bg-[var(--surface)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)]"
                  style={{ width: `${(s.avgDwellMs / maxDwell) * 100}%` }}
                />
              </div>
              <span className="w-12 text-right text-[10px] text-[var(--text-tertiary)]">
                {(s.avgDwellMs / 1000).toFixed(1)}s
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
