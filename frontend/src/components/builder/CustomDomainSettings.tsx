'use client';

import { useState, useEffect, useCallback } from 'react';
import { getCustomDomain, setCustomDomain, removeCustomDomain } from '@/lib/api';
import type { CustomDomainConfig, CustomDomainStatus } from '@/types';

/**
 * Custom Domain Settings panel.
 *
 * Allows the user to configure a custom domain for their deployed app.
 * Shows DNS instructions and verification status.
 *
 * Assumptions:
 *   - Verification happens out-of-band (admin or cron job). The UI polls
 *     on mount and provides a manual refresh button.
 *   - One domain per task (the backend enforces this).
 */

interface CustomDomainSettingsProps {
  taskId: string;
}

const STATUS_LABELS: Record<CustomDomainStatus, { label: string; color: string }> = {
  pending_verification: { label: 'Pending Verification', color: 'var(--warning, #f59e0b)' },
  verified: { label: 'Verified', color: 'var(--accent, #22c55e)' },
  failed: { label: 'Failed', color: 'var(--error, #ef4444)' },
};

export default function CustomDomainSettings({ taskId }: CustomDomainSettingsProps) {
  const [config, setConfig] = useState<CustomDomainConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [domainInput, setDomainInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const fetchDomain = useCallback(async () => {
    try {
      setLoading(true);
      const result = await getCustomDomain(taskId);
      setConfig(result);
      if (result.domain) {
        setDomainInput(result.domain);
      }
    } catch (err) {
      console.error('Failed to load custom domain config', err);
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    fetchDomain();
  }, [fetchDomain]);

  const handleSave = async () => {
    const trimmed = domainInput.trim().toLowerCase();
    if (!trimmed) {
      setError('Please enter a domain');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const result = await setCustomDomain(taskId, trimmed);
      setConfig(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to set domain';
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    setRemoving(true);
    setError(null);
    try {
      await removeCustomDomain(taskId);
      setConfig({ domain: null, status: null, dnsInstructions: [], verifiedAt: null, createdAt: null });
      setDomainInput('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to remove domain';
      setError(msg);
    } finally {
      setRemoving(false);
    }
  };

  const hasDomain = config?.domain && config?.status;
  const statusInfo = config?.status ? STATUS_LABELS[config.status] : null;

  return (
    <div className="border border-[var(--border)] bg-[var(--bg-primary)]">
      {/* Header — clickable to expand/collapse */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between px-3 py-2 text-left transition-colors hover:bg-[var(--bg-secondary)]"
      >
        <div className="flex items-center gap-2">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="text-[var(--text-secondary)]">
            <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.2" />
            <path d="M2 7h10M7 1.5c-1.5 1.5-2 3.5-2 5.5s.5 4 2 5.5M7 1.5c1.5 1.5 2 3.5 2 5.5s-.5 4-2 5.5" stroke="currentColor" strokeWidth="1" />
          </svg>
          <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-primary)]">
            Custom Domain
          </span>
          {hasDomain && statusInfo && (
            <span
              className="font-mono text-[8px] uppercase tracking-[0.1em] px-1.5 py-0.5"
              style={{ backgroundColor: statusInfo.color, color: '#000' }}
            >
              {statusInfo.label}
            </span>
          )}
        </div>
        <svg
          width="10"
          height="10"
          viewBox="0 0 10 10"
          fill="none"
          className={`text-[var(--text-tertiary)] transition-transform ${expanded ? 'rotate-180' : ''}`}
        >
          <path d="M2 4l3 3 3-3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="square" />
        </svg>
      </button>

      {expanded && (
        <div className="border-t border-[var(--border)] px-3 py-3 space-y-3">
          {loading ? (
            <p className="font-mono text-[10px] text-[var(--text-tertiary)]">Loading...</p>
          ) : (
            <>
              {/* Domain input */}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={domainInput}
                  onChange={(e) => {
                    setDomainInput(e.target.value);
                    setError(null);
                  }}
                  placeholder="app.yourdomain.com"
                  className="flex-1 border border-[var(--border)] bg-[var(--bg-secondary)] px-2 py-1.5 font-mono text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                  disabled={saving}
                />
                <button
                  onClick={handleSave}
                  disabled={saving || !domainInput.trim()}
                  className="shrink-0 border border-[var(--accent)] bg-transparent px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--accent)] transition-all hover:bg-[var(--accent)] hover:text-[var(--bg-primary)] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {saving ? '...' : hasDomain ? 'Update' : 'Connect domain'}
                </button>
              </div>

              {error && (
                <p className="font-mono text-[10px] text-[var(--error, #ef4444)]">{error}</p>
              )}

              {/* DNS Instructions */}
              {hasDomain && config.dnsInstructions.length > 0 && (
                <div className="space-y-2">
                  <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-secondary)]">
                    DNS Configuration
                  </p>
                  <div className="border border-[var(--border)] bg-[var(--bg-secondary)] p-2 space-y-1">
                    {config.dnsInstructions.map((dns, i) => (
                      <div key={i} className="font-mono text-[10px] text-[var(--text-primary)]">
                        <span className="text-[var(--text-tertiary)]">{dns.type}</span>{' '}
                        <span className="text-[var(--accent)]">{dns.name}</span>{' '}
                        <span className="text-[var(--text-tertiary)]">-&gt;</span>{' '}
                        <span className="select-all">{dns.value}</span>
                      </div>
                    ))}
                  </div>
                  <p className="font-mono text-[9px] text-[var(--text-tertiary)]">
                    Add this CNAME record in your DNS provider. Verification may take a few minutes after DNS propagation.
                  </p>
                </div>
              )}

              {/* Domain status details */}
              {hasDomain && (
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={fetchDomain}
                      className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-secondary)] underline transition-colors hover:text-[var(--text-primary)]"
                    >
                      Refresh Status
                    </button>
                    {config.verifiedAt && (
                      <span className="font-mono text-[9px] text-[var(--text-tertiary)]">
                        Verified {new Date(config.verifiedAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  <button
                    onClick={handleRemove}
                    disabled={removing}
                    className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--error, #ef4444)] transition-colors hover:underline disabled:opacity-40"
                  >
                    {removing ? 'Removing...' : 'Remove Domain'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
