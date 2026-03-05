'use client';

import { useEffect, useState } from 'react';
import { getHealthChecks, triggerRedeploy, getTaskErrors, getAutoFixHistory, getRunbook, type AppError, type AutoFixEntry } from '@/lib/api';

interface SLO { metric: string; target: number; unit: string }
interface ChecklistItem { phase: string; description: string; command?: string }
interface Playbook { scenario: string; detect: string; mitigate: string }

interface OperateWorkspaceProps {
  taskId: string;
  slos?: SLO[];
  checklist?: ChecklistItem[];
  playbooks?: Playbook[];
  runbookUrl?: string;
}

export default function OperateWorkspace({
  taskId, slos = [], checklist = [], playbooks = [], runbookUrl,
}: OperateWorkspaceProps) {
  const isEmpty = !slos.length && !checklist.length && !playbooks.length;
  const [health, setHealth] = useState<{
    checks: Array<{ endpoint: string; status_code: number; latency_ms: number; checked_at: string }>;
    uptimePct: number;
  } | null>(null);
  const [errors, setErrors] = useState<AppError[]>([]);
  const [fixes, setFixes] = useState<AutoFixEntry[]>([]);
  const [redeploying, setRedeploying] = useState(false);
  const [runbookMd, setRunbookMd] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'status' | 'errors' | 'fixes' | 'runbook' | 'checklist' | 'playbooks'>('status');

  useEffect(() => {
    if (!taskId) return;
    getRunbook(taskId).then(({ runbookMd: md }) => setRunbookMd(md)).catch(() => {});
  }, [taskId]);

  useEffect(() => {
    if (!taskId) return;
    getHealthChecks(taskId).then(setHealth).catch(() => {});
    getTaskErrors(taskId).then(r => setErrors(r.errors)).catch(() => {});
    getAutoFixHistory(taskId).then(r => setFixes(r.fixes)).catch(() => {});
    const interval = setInterval(() => {
      getHealthChecks(taskId).then(setHealth).catch(() => {});
      getTaskErrors(taskId).then(r => setErrors(r.errors)).catch(() => {});
      getAutoFixHistory(taskId).then(r => setFixes(r.fixes)).catch(() => {});
    }, 30000);
    return () => clearInterval(interval);
  }, [taskId]);

  const handleRedeploy = async () => {
    setRedeploying(true);
    try {
      await triggerRedeploy(taskId);
    } finally {
      setRedeploying(false);
    }
  };

  if (isEmpty && !health && !errors.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4">
        <div className="h-12 w-12 border-2 border-[var(--border)] flex items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="text-[var(--text-tertiary)]">
            <rect x="3" y="3" width="14" height="14" stroke="currentColor" strokeWidth="1.5" />
            <path d="M7 10h6M10 7v6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
          </svg>
        </div>
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
          Operational tools will appear once your app is deployed
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* Header with redeploy */}
      <div className="flex items-center justify-between border-b-2 border-[var(--border)] px-4 py-3">
        <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-primary)]">Deploy & Operate</h3>
        <button onClick={handleRedeploy} disabled={redeploying}
          className="border-2 border-[var(--border-strong)] bg-[var(--accent)] px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50">
          {redeploying ? 'Redeploying...' : 'Redeploy'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b-2 border-[var(--border)]">
        {(['status', 'errors', 'fixes', 'runbook', 'checklist', 'playbooks'] as const).map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={`relative px-4 py-2 font-mono text-[10px] uppercase tracking-[0.15em] ${
              activeTab === tab ? 'border-b-2 border-[var(--accent)] text-[var(--accent)]' : 'text-[var(--text-tertiary)]'
            }`}>
            {tab}
            {tab === 'errors' && errors.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[var(--error)] font-mono text-[8px] text-white">
                {errors.length > 9 ? '9+' : errors.length}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {activeTab === 'status' && (
          <div className="flex flex-col gap-4">
            {/* SLOs */}
            {slos.length > 0 && (
              <div className="border-2 border-[var(--border)] bg-[var(--bg-secondary)] p-4">
                <h4 className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">SLOs</h4>
                {slos.map((slo, i) => (
                  <div key={i} className="flex items-center justify-between py-1.5">
                    <span className="font-mono text-xs text-[var(--text-secondary)]">{slo.metric}</span>
                    <span className="font-mono text-xs font-medium text-[var(--text-primary)]">
                      {slo.target}{slo.unit}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Health status */}
            {health && (
              <div className="border-2 border-[var(--border)] bg-[var(--bg-secondary)] p-4">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Health</h4>
                  <span className={`font-mono text-xs font-medium ${health.uptimePct >= 99 ? 'text-[var(--success)]' : 'text-[var(--warning)]'}`}>
                    {health.uptimePct}% uptime
                  </span>
                </div>
                {health.checks.length === 0 ? (
                  <p className="font-mono text-[10px] text-[var(--text-tertiary)]">No checks recorded yet — runs every 5 min</p>
                ) : (
                  health.checks.slice(0, 5).map((c, i) => (
                    <div key={i} className="flex items-center justify-between py-1 font-mono text-[10px]">
                      <span className="text-[var(--text-tertiary)]">{new Date(c.checked_at).toLocaleTimeString()}</span>
                      <span className={c.status_code >= 200 && c.status_code < 400 ? 'text-[var(--success)]' : 'text-[var(--error)]'}>
                        {c.status_code || 'timeout'} / {c.latency_ms}ms
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'errors' && (
          <div className="flex flex-col gap-2">
            {errors.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--success)]">No errors</span>
                <span className="font-mono text-[9px] text-[var(--text-tertiary)]">API errors will appear here in real-time</span>
              </div>
            ) : (
              errors.map((err) => (
                <div key={err.id} className="border-2 border-[var(--error)] bg-[var(--bg-secondary)] p-3">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-[10px] font-medium text-[var(--error)]">
                      {err.method} {err.path}
                    </span>
                    <span className="font-mono text-[9px] text-[var(--text-tertiary)]">
                      {new Date(err.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="font-mono text-[10px] text-[var(--text-secondary)] break-all">{err.message}</p>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'fixes' && (
          <div className="flex flex-col gap-2">
            {fixes.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">No auto-fixes yet</span>
                <span className="font-mono text-[9px] text-[var(--text-tertiary)]">Self-healing runs when errors are detected</span>
              </div>
            ) : (
              fixes.map((fix) => (
                <div key={fix.id} className="border-2 border-[var(--border)] bg-[var(--bg-secondary)] p-3">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-[10px] font-medium" style={{ color: fix.fix_applied ? 'var(--success)' : 'var(--text-tertiary)' }}>
                      {fix.fix_applied ? '\u2713 Fix applied' : '\u2014 No fix needed'}
                    </span>
                    <span className="font-mono text-[9px] text-[var(--text-tertiary)]">
                      {new Date(fix.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="font-mono text-[10px] text-[var(--text-secondary)] break-all">{fix.analysis}</p>
                  <div className="mt-1">
                    <span className="font-mono text-[9px] text-[var(--text-tertiary)]">{fix.errors_found} error{fix.errors_found !== 1 ? 's' : ''} found</span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'checklist' && (
          <div className="flex flex-col gap-2">
            {['pre_deploy', 'deploy', 'post_deploy'].map(phase => (
              <div key={phase}>
                <h4 className="mb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
                  {phase.replace('_', '-')}
                </h4>
                {checklist.filter(c => c.phase === phase).map((item, i) => (
                  <div key={i} className="flex items-start gap-2 py-1.5">
                    <span className="mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center border-2 border-[var(--border-strong)] bg-transparent cursor-pointer" />
                    <span className="font-mono text-xs text-[var(--text-secondary)]">{item.description}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {activeTab === 'playbooks' && (
          <div className="flex flex-col gap-3">
            {playbooks.map((pb, i) => (
              <details key={i} className="border-2 border-[var(--border)] bg-[var(--bg-secondary)]">
                <summary className="cursor-pointer px-4 py-3 font-mono text-xs text-[var(--text-primary)]">
                  {pb.scenario}
                </summary>
                <div className="border-t-2 border-[var(--border)] px-4 py-3 font-mono text-[10px] text-[var(--text-secondary)]">
                  <p><strong>Detect:</strong> {pb.detect}</p>
                  <p className="mt-1"><strong>Mitigate:</strong> {pb.mitigate}</p>
                </div>
              </details>
            ))}
          </div>
        )}

        {activeTab === 'runbook' && (
          <pre className="whitespace-pre-wrap font-mono text-xs text-[var(--text-secondary)]">
            {runbookMd ?? (runbookUrl ? 'Fetching runbook...' : 'No runbook generated yet')}
          </pre>
        )}
      </div>
    </div>
  );
}
