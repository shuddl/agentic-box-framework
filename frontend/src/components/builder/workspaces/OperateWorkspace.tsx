'use client';

import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { getHealthChecks, triggerRedeploy, getTaskErrors, getAutoFixHistory, getRunbook, type AppError, type AutoFixEntry } from '@/lib/api';
import { triggerGenerate } from '@features/operate/frontend/api';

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
  const [regenerating, setRegenerating] = useState(false);
  const [runbookMd, setRunbookMd] = useState<string | null>(null);
  const [runbookLoading, setRunbookLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'status' | 'errors' | 'fixes' | 'runbook' | 'checklist' | 'playbooks'>('status');
  const [checkedItems, setCheckedItems] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem(`checklist-${taskId}`);
      return saved ? new Set(JSON.parse(saved) as string[]) : new Set();
    } catch { return new Set(); }
  });

  const toggleCheck = (key: string) => {
    setCheckedItems(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      try { localStorage.setItem(`checklist-${taskId}`, JSON.stringify(Array.from(next))); } catch {}
      return next;
    });
  };

  useEffect(() => {
    if (!taskId) return;
    setRunbookLoading(true);
    getRunbook(taskId)
      .then(({ runbookMd: md }) => setRunbookMd(md))
      .catch(() => {})
      .finally(() => setRunbookLoading(false));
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

  const [confirmRedeploy, setConfirmRedeploy] = useState(false);

  const handleRedeploy = async () => {
    if (!confirmRedeploy) {
      setConfirmRedeploy(true);
      return;
    }
    setConfirmRedeploy(false);
    setRedeploying(true);
    try {
      await triggerRedeploy(taskId);
    } finally {
      setRedeploying(false);
    }
  };

  const handleRegenerate = async () => {
    setRegenerating(true);
    try {
      await triggerGenerate(taskId, () => Promise.resolve(null));
      // Re-fetch runbook after a short delay to allow backend to process
      setTimeout(() => {
        getRunbook(taskId).then(({ runbookMd: md }) => setRunbookMd(md)).catch(() => {});
      }, 3000);
    } catch {
      // Silently fail — the button returning to idle state signals the user
    } finally {
      setRegenerating(false);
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
        <div className="flex items-center gap-2">
          {confirmRedeploy && (
            <button
              onClick={() => setConfirmRedeploy(false)}
              className="border border-[var(--border)] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition-colors"
            >
              Cancel
            </button>
          )}
          <button onClick={handleRedeploy} disabled={redeploying}
            className={`border-2 px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-white disabled:opacity-50 ${
              confirmRedeploy
                ? 'border-[var(--error)] bg-[var(--error)] hover:opacity-90'
                : 'border-[var(--border-strong)] bg-[var(--accent)] hover:bg-[var(--accent-hover)]'
            }`}>
            {redeploying ? 'Redeploying...' : confirmRedeploy ? 'Confirm Redeploy' : 'Redeploy'}
          </button>
        </div>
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
                  <p className="font-mono text-[10px] text-[var(--text-tertiary)]">No health checks recorded yet — monitoring starts after deploy</p>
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
                {checklist.filter(c => c.phase === phase).map((item, i) => {
                  const key = `${phase}-${i}`;
                  const checked = checkedItems.has(key);
                  return (
                    <div key={i} className="flex items-start gap-2 py-1.5">
                      <button
                        onClick={() => toggleCheck(key)}
                        className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center border-2 transition-colors cursor-pointer
                          ${checked ? 'border-[var(--accent)] bg-[var(--accent)]' : 'border-[var(--border-strong)] bg-transparent hover:border-[var(--accent)]'}`}
                        aria-label={checked ? 'Mark incomplete' : 'Mark complete'}
                      >
                        {checked && (
                          <svg width="8" height="8" viewBox="0 0 10 10" fill="none">
                            <path d="M2 5.5L4 7.5L8 3" stroke="white" strokeWidth="1.5" strokeLinecap="square" />
                          </svg>
                        )}
                      </button>
                      <span className={`font-mono text-xs ${checked ? 'line-through text-[var(--text-tertiary)]' : 'text-[var(--text-secondary)]'}`}>
                        {item.description}
                      </span>
                    </div>
                  );
                })}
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
          <div className="flex flex-col gap-3">
            <div className="flex gap-2">
              <button
                onClick={handleRegenerate}
                disabled={regenerating}
                className="self-start border border-[var(--border)] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-all disabled:opacity-50"
              >
                {regenerating ? 'Regenerating...' : 'Regenerate Runbook'}
              </button>
              {runbookMd && (
                <button
                  onClick={() => {
                    const blob = new Blob([runbookMd], { type: 'text/markdown' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `runbook-${taskId.slice(0, 8)}.md`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="self-start border border-[var(--border)] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-all"
                >
                  ↓ Download Runbook
                </button>
              )}
            </div>
            {runbookLoading ? (
              <p className="font-mono text-[10px] text-[var(--text-tertiary)]">
                Fetching runbook...
              </p>
            ) : runbookMd ? (
              <div className="prose prose-invert prose-sm max-w-none font-mono text-[11px]
                [&_h1]:text-[var(--text-primary)] [&_h1]:text-sm [&_h1]:font-mono [&_h1]:uppercase [&_h1]:tracking-[0.15em] [&_h1]:mb-2
                [&_h2]:text-[var(--text-primary)] [&_h2]:text-xs [&_h2]:font-mono [&_h2]:uppercase [&_h2]:tracking-[0.1em] [&_h2]:mb-1.5
                [&_h3]:text-[var(--text-secondary)] [&_h3]:text-[11px] [&_h3]:font-mono [&_h3]:mb-1
                [&_p]:text-[var(--text-secondary)] [&_p]:text-[11px] [&_p]:leading-relaxed
                [&_li]:text-[var(--text-secondary)] [&_li]:text-[11px]
                [&_code]:text-[var(--accent)] [&_code]:bg-[var(--surface)] [&_code]:px-1
                [&_pre]:bg-[var(--bg-secondary)] [&_pre]:border [&_pre]:border-[var(--border)] [&_pre]:p-3 [&_pre]:overflow-x-auto">
                <ReactMarkdown>{runbookMd}</ReactMarkdown>
              </div>
            ) : (
              <p className="font-mono text-[10px] text-[var(--text-tertiary)]">
                No runbook generated yet — click &ldquo;Regenerate Runbook&rdquo; to create one.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
