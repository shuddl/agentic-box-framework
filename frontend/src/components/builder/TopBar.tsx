'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useStore } from '@/store';
import { rollbackVersion, getSecretStatus, publishProject, getCustomDomain, exportProjectZip } from '@/lib/api';
import type { SecretStatusItem } from '@/lib/api';
import type { CustomDomainConfig } from '@/types';
import { SignInButton, SignedIn, SignedOut, UserButton } from '@clerk/clerk-react';
import { CollaborationModal } from '@features/collaboration/frontend';
// M2.1 / M6 — Email notification settings (Wave 2B)
import EmailSettings from '@features/email/frontend/EmailSettings';
import ShareModal from './ShareModal';

interface TopBarProps {
  projectTitle?: string;
  clerkEnabled: boolean;
}

export default function TopBar({ projectTitle, clerkEnabled }: TopBarProps) {
  const selectedProjectId = useStore((s) => s.selectedProjectId);
  const setSelectedProject = useStore((s) => s.setSelectedProject);
  const previewMode = useStore((s) => s.previewMode);
  const setPreviewMode = useStore((s) => s.setPreviewMode);
  const previewUrl = useStore((s) => s.previewUrl);
  const activeModule = useStore((s) => s.activeModule);
  const setActiveModule = useStore((s) => s.setActiveModule);
  const buildVersion = useStore((s) => s.buildVersion);
  const mobilePane = useStore((s) => s.mobilePane);
  const setMobilePane = useStore((s) => s.setMobilePane);
  // Task 4: look up the selected project to read its status for publish state
  const projects = useStore((s) => s.projects);
  const updateProject = useStore((s) => s.updateProject);
  const project = selectedProjectId ? projects.find((p) => p.id === selectedProjectId) ?? null : null;

  const [customDomain, setCustomDomain] = useState<CustomDomainConfig | null>(null);
  const [rollingBack, setRollingBack] = useState(false);
  const [showCollab, setShowCollab] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  // Settings dropdown (email notifications panel — Wave 2B M6)
  const [showSettings, setShowSettings] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);
  // Tracks whether any API keys required for building are missing.
  // Loaded once on mount so we can warn the user before they hit a build error.
  // Assumption: secrets are global (not per-project) so we load once regardless
  // of which project is selected.
  const [missingSecrets, setMissingSecrets] = useState<SecretStatusItem[]>([]);
  // Task 4: publish flow state
  const [publishing, setPublishing] = useState(false);
  // GAP-006: export flow state
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    getSecretStatus()
      .then(({ secrets }) => {
        setMissingSecrets(secrets.filter((s) => !s.configured));
      })
      .catch(() => {}); // Non-critical — missing secrets are also surfaced via SSE
  }, []);

  // Load custom domain config whenever the selected project changes.
  // Shown in the TopBar right section as a domain indicator (verified ✓ or Pending).
  useEffect(() => {
    if (!selectedProjectId) {
      setCustomDomain(null);
      return;
    }
    getCustomDomain(selectedProjectId)
      .then(setCustomDomain)
      .catch(() => setCustomDomain(null));
  }, [selectedProjectId]);

  // Close settings dropdown when clicking outside
  useEffect(() => {
    if (!showSettings) return;
    function handleClickOutside(e: MouseEvent) {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setShowSettings(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showSettings]);

  const handleRollback = async () => {
    if (!selectedProjectId || rollingBack || !buildVersion || buildVersion <= 1) return;
    setRollingBack(true);
    try {
      const result = await rollbackVersion(selectedProjectId);
      if (result.success) {
        useStore.getState().setBuildVersion(result.version);
      }
    } catch {
      // Rollback error handled via SSE broadcast
    } finally {
      setRollingBack(false);
    }
  };

  // Task 4: publish handler — calls the backend publish endpoint and updates store
  // Assumption: after a successful publish, the preview_url IS the permanent live URL.
  // We update the project status in the store so the UI immediately shows "Published" state.
  const handlePublish = async () => {
    if (!selectedProjectId || publishing) return;
    setPublishing(true);
    try {
      const { publishedUrl } = await publishProject(selectedProjectId);
      if (publishedUrl) {
        useStore.getState().setPreviewUrl(publishedUrl);
      }
      // Mark project as published in local store so the button flips immediately
      updateProject(selectedProjectId, { status: 'published' });
    } catch {
      // Publish error — silently degrade; user can retry
    } finally {
      setPublishing(false);
    }
  };

  // GAP-006: Export handler — requests a zip download URL from the backend.
  // Assumption: exportProjectZip returns { downloadUrl } and we open it in a new tab.
  // Falls back to opening the export endpoint directly if the zip endpoint fails.
  const handleExport = async () => {
    if (!selectedProjectId || exporting) return;
    setExporting(true);
    try {
      const { downloadUrl } = await exportProjectZip(selectedProjectId);
      console.log('[topbar] export_started', { taskId: selectedProjectId, downloadUrl });
      window.open(downloadUrl, '_blank');
    } catch {
      // Fallback: open the raw export endpoint directly
      window.open(`/api/tasks/${selectedProjectId}/export`, '_blank');
    } finally {
      setExporting(false);
    }
  };

  const handleShare = () => {
    const url = liveUrl ?? previewUrl;
    if (url) {
      navigator.clipboard.writeText(url).then(() => {
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2000);
      }).catch(() => {});
    } else {
      // No URL yet — open collaboration modal as fallback
      setShowCollab(true);
    }
  };

  const isPublished = project?.status === 'published';
  // The live URL after publishing is either the URL returned from the API (stored in previewUrl)
  // or the project's own previewUrl field if it was published in a prior session
  const liveUrl = previewUrl ?? project?.previewUrl ?? null;

  return (
    <header className="flex h-11 shrink-0 items-center justify-between border-b-2 border-[var(--border-strong)] bg-[var(--bg-primary)] px-4">
      {/* Left */}
      <div className="flex items-center gap-3">
        {selectedProjectId ? (
          <>
            <button
              onClick={() => setSelectedProject(null)}
              className="flex h-7 w-7 items-center justify-center border border-[var(--border)] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-95"
              aria-label="Back to projects"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M9 3L5 7l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
              </svg>
            </button>
            <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[var(--text-primary)] truncate max-w-[180px] md:max-w-[300px]">
              {projectTitle || 'Untitled'}
            </span>
            {buildVersion !== null && buildVersion > 0 && (
              <div className="flex items-center gap-1 shrink-0">
                <span className="font-mono text-[9px] uppercase tracking-[0.1em] px-1.5 py-0.5 bg-[var(--accent)] text-[var(--bg-primary)]">
                  v{buildVersion}
                </span>
                {buildVersion > 1 && (
                  <button
                    onClick={handleRollback}
                    disabled={rollingBack}
                    className="flex h-5 items-center gap-0.5 border border-[var(--border)] px-1.5 font-mono text-[8px] uppercase tracking-[0.1em] text-[var(--text-tertiary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-40"
                    title={`Roll back to v${buildVersion - 1}`}
                  >
                    <svg width="8" height="8" viewBox="0 0 10 10" fill="none">
                      <path d="M3 1v3H0M0.3 4A4.5 4.5 0 1 1 1 7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="square" />
                    </svg>
                    {rollingBack ? '...' : 'Undo'}
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="flex items-center gap-4">
            <a href="/" className="flex items-center gap-3">
              <div className="flex h-6 w-6 items-center justify-center border-2 border-[var(--accent)]">
                <span className="font-mono text-[10px] font-bold text-[var(--accent)]">A</span>
              </div>
              <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--text-primary)]">
                AgentBox
              </span>
            </a>
            <a href="/templates" className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors">
              Templates
            </a>
            <a href="/team" className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors">
              Team
            </a>
            {process.env.NEXT_PUBLIC_ADMIN_ENABLED === 'true' && (
              <a href="/admin" className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors">
                Admin
              </a>
            )}
          </div>
        )}
      </div>

      {/* Center — view toggle + mobile pane toggle */}
      <div className="flex items-center gap-2">
        {selectedProjectId && (
          <>
            {/* Mobile pane toggle */}
            <div className="flex md:hidden">
              <button
                onClick={() => setMobilePane(mobilePane === 'chat' ? 'preview' : 'chat')}
                className="flex h-7 items-center gap-1 border border-[var(--border)] px-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-95"
              >
                {mobilePane === 'chat' ? (
                  <>
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <circle cx="5" cy="5" r="2" stroke="currentColor" strokeWidth="1" />
                      <path d="M0 5s2-4 5-4 5 4 5 4-2 4-5 4-5-4-5-4z" stroke="currentColor" strokeWidth="1" />
                    </svg>
                    Preview
                  </>
                ) : (
                  <>
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <path d="M1 2h8M1 5h5M1 8h6" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
                    </svg>
                    Chat
                  </>
                )}
              </button>
            </div>

            {/* Desktop view toggle */}
            <div className="hidden md:flex items-center">
              {(['preview', 'code'] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => {
                    setPreviewMode(v);
                    if (activeModule !== 'default') setActiveModule('default');
                  }}
                  className={`
                    flex items-center gap-1.5 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r first:border-l transition-all
                    ${previewMode === v && activeModule === 'default'
                      ? 'border-[var(--border-strong)] bg-[var(--text-primary)] text-[var(--bg-primary)]'
                      : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                    }
                  `}
                >
                  {v === 'preview' && (
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <circle cx="5" cy="5" r="2" stroke="currentColor" strokeWidth="1" />
                      <path d="M0 5s2-4 5-4 5 4 5 4-2 4-5 4-5-4-5-4z" stroke="currentColor" strokeWidth="1" />
                    </svg>
                  )}
                  {v === 'code' && (
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <path d="M3 2L0 5l3 3M7 2l3 3-3 3" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
                    </svg>
                  )}
                  {v}
                </button>
              ))}

              {/* Group divider */}
              <div className="w-px h-5 bg-[var(--border)] mx-1" />

              {/* Image generator toggle */}
              <button
                onClick={() => setActiveModule(activeModule === 'image_generator' ? 'default' : 'image_generator')}
                className={`
                  flex items-center gap-1.5 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r transition-all
                  ${activeModule === 'image_generator'
                    ? 'border-[var(--border-strong)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }
                `}
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <rect x="1" y="1.5" width="8" height="7" rx="0.5" stroke="currentColor" strokeWidth="1" />
                  <circle cx="3.5" cy="4" r="1" fill="currentColor" />
                  <path d="M1 7.5l2.5-2.5 1.5 1.5 1.5-2L9 7.5" stroke="currentColor" strokeWidth="0.8" strokeLinejoin="round" />
                </svg>
                Image
              </button>

              {/* Task 10: Specialist agents toggle */}
              <button
                onClick={() => setActiveModule(activeModule === 'agents' ? 'default' : 'agents')}
                className={`
                  flex items-center gap-1.5 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r transition-all
                  ${activeModule === 'agents'
                    ? 'border-[var(--border-strong)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }
                `}
                title="Specialist Agents"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M5 1L6.5 4H10L7 6L8.5 9.5L5 7.5L1.5 9.5L3 6L0 4H3.5L5 1Z" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" fill="none" />
                </svg>
                Agents
              </button>

              {/* Task 9: Control panel toggle */}
              <button
                onClick={() => setActiveModule(activeModule === 'control_panel' ? 'default' : 'control_panel')}
                className={`
                  flex items-center gap-1.5 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r transition-all
                  ${activeModule === 'control_panel'
                    ? 'border-[var(--border-strong)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }
                `}
                title="App Control Panel"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <rect x="0.5" y="0.5" width="9" height="9" rx="0.5" stroke="currentColor" strokeWidth="1" />
                  <path d="M0.5 3.5h9" stroke="currentColor" strokeWidth="1" />
                  <circle cx="2.5" cy="2" r="0.7" fill="currentColor" />
                  <circle cx="4.5" cy="2" r="0.7" fill="currentColor" />
                </svg>
                Controls
              </button>

              {/* Group divider */}
              <div className="w-px h-5 bg-[var(--border)] mx-1" />

              {/* Grow workspace toggle */}
              <button
                onClick={() => setActiveModule(activeModule === 'growth_lab' ? 'default' : 'growth_lab')}
                className={`
                  flex items-center gap-1.5 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r transition-all
                  ${activeModule === 'growth_lab'
                    ? 'border-[var(--border-strong)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }
                `}
                title="Growth experiments, landing pages, marketing"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M1 9L5 2l4 7H1z" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
                </svg>
                Growth
              </button>

              {/* Pitch Deck workspace toggle */}
              <button
                onClick={() => setActiveModule(activeModule === 'pitch_deck' ? 'default' : 'pitch_deck')}
                className={`
                  flex items-center gap-1.5 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r transition-all
                  ${activeModule === 'pitch_deck'
                    ? 'border-[var(--border-strong)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }
                `}
                title="Pitch Deck — Investor-ready presentations"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <rect x="1" y="2" width="8" height="6" rx="0.5" stroke="currentColor" strokeWidth="1" />
                  <path d="M3.5 5h3M3.5 6.5h2" stroke="currentColor" strokeWidth="0.8" strokeLinecap="round" />
                </svg>
                Deck
              </button>

              {/* Operate workspace toggle */}
              <button
                onClick={() => setActiveModule(activeModule === 'deploy_operate' ? 'default' : 'deploy_operate')}
                className={`
                  flex items-center gap-1.5 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r transition-all
                  ${activeModule === 'deploy_operate'
                    ? 'border-[var(--border-strong)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }
                `}
                title="Monitoring, runbooks, maintenance"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <rect x="0.5" y="0.5" width="9" height="9" stroke="currentColor" strokeWidth="1" />
                  <path d="M0.5 3.5h9M3.5 3.5v6" stroke="currentColor" strokeWidth="1" />
                </svg>
                Monitor
              </button>
            </div>
          </>
        )}
      </div>

      {/* Right */}
      <div className="flex items-center gap-3">
        {/* Custom domain indicator — shows domain with verified ✓ or amber Pending badge */}
        {selectedProjectId && customDomain?.domain && (
          <div className="flex items-center gap-1.5 border border-[var(--border)] px-2 py-1 font-mono text-[9px]">
            <span className="text-[var(--text-secondary)]">{customDomain.domain}</span>
            {customDomain.status === 'pending_verification' && (
              <span className="uppercase tracking-[0.1em] text-[var(--warning,#f59e0b)]">
                Pending
              </span>
            )}
            {customDomain.status === 'verified' && (
              <span className="uppercase tracking-[0.1em] text-[var(--accent)]">
                ✓
              </span>
            )}
          </div>
        )}

        {/* GAP-006: Export button — downloads a zip of the project files */}
        {selectedProjectId && (
          <button
            onClick={handleExport}
            disabled={exporting}
            className="flex items-center gap-1.5 border border-[var(--border)] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-95 disabled:opacity-40"
            aria-label="Export project"
            title="Download project files as zip"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M5 1v6M2 5l3 3 3-3M1 9h8" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
            </svg>
            {exporting ? 'Exporting...' : 'Export'}
          </button>
        )}

        {selectedProjectId && (
          <button
            onClick={handleShare}
            className="flex items-center gap-1.5 border border-[var(--border)] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-95"
            aria-label="Copy app link"
            title={liveUrl || previewUrl ? 'Copy app link to clipboard' : 'Share project'}
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <circle cx="8" cy="2" r="1.5" stroke="currentColor" strokeWidth="1" />
              <circle cx="2" cy="5" r="1.5" stroke="currentColor" strokeWidth="1" />
              <circle cx="8" cy="8" r="1.5" stroke="currentColor" strokeWidth="1" />
              <path d="M3.4 4.3L6.6 2.7M3.4 5.7L6.6 7.3" stroke="currentColor" strokeWidth="0.9" />
            </svg>
            {shareCopied ? 'Copied!' : 'Share'}
          </button>
        )}

        {/* Task 4: Publish flow
            - Not yet published + has a preview URL: show Publish button that calls the API
            - Already published: show "Published" pill that copies the live URL on click
            - No preview URL yet (app not built): omit the button entirely
        */}
        {selectedProjectId && !isPublished && liveUrl && (
          <button
            onClick={handlePublish}
            disabled={publishing}
            className="flex items-center gap-1.5 border-2 border-[var(--border-strong)] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-primary)] transition-all hover:bg-[var(--text-primary)] hover:text-[var(--bg-primary)] active:scale-95 disabled:opacity-40"
            title="Publish app and get a shareable link"
          >
            {publishing ? (
              'Publishing...'
            ) : (
              <>
                Publish
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M5 7V1M2 4l3-3 3 3M1 9h8" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
                </svg>
              </>
            )}
          </button>
        )}
        {selectedProjectId && isPublished && (
          <div className="flex items-center gap-1">
            {/* Copy URL button */}
            <button
              onClick={() => liveUrl && navigator.clipboard.writeText(liveUrl).catch(() => {})}
              className="flex items-center gap-1.5 border border-[var(--accent)] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--accent)] transition-all hover:bg-[var(--accent)]/10 active:scale-95"
              title={liveUrl ? `Copy: ${liveUrl}` : 'No live URL available'}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="M4 1H1v8h8V6M6 1h3v3M5 5L9 1" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
              </svg>
              Published
            </button>
            {/* Open live URL */}
            {liveUrl && (
              <a
                href={liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-7 w-7 items-center justify-center border border-[var(--accent)] text-[var(--accent)] transition-all hover:bg-[var(--accent)]/10 active:scale-95"
                title="Open live app"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M3 7L7 3M7 3H4M7 3v3" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
                </svg>
              </a>
            )}
          </div>
        )}

        {/* Settings dropdown — email notifications (Wave 2B M6) */}
        <div ref={settingsRef} className="relative">
          <button
            onClick={() => setShowSettings((v) => !v)}
            className={`flex h-7 w-7 items-center justify-center border transition-all active:scale-95 ${
              showSettings
                ? 'border-[var(--border-strong)] text-[var(--text-primary)] bg-[var(--bg-hover)]'
                : 'border-[var(--border)] text-[var(--text-tertiary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
            aria-label="Settings"
            title="Notification settings"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <circle cx="6" cy="6" r="2" stroke="currentColor" strokeWidth="1" />
              <path d="M6 1v1.5M6 9.5V11M1 6h1.5M9.5 6H11M2.4 2.4l1.1 1.1M8.5 8.5l1.1 1.1M9.6 2.4L8.5 3.5M3.5 8.5L2.4 9.6" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
            </svg>
          </button>

          {showSettings && (
            <div className="absolute right-0 top-full z-50 mt-1 w-72 border border-[var(--border)] bg-[#111]">
              <div className="border-b border-[var(--border)] px-3 py-2">
                <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
                  Settings
                </span>
              </div>
              <div className="p-2">
                <EmailSettings />
              </div>
            </div>
          )}
        </div>
        {clerkEnabled && (
          <>
            <SignedOut>
              <SignInButton mode="modal">
                <button className="border border-[var(--border)] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]">
                  Sign in
                </button>
              </SignInButton>
            </SignedOut>
            <SignedIn>
              <Link
                href="/billing"
                className="flex h-7 items-center border border-[var(--border)] px-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                title="Billing & usage"
              >
                Billing
              </Link>
              <UserButton afterSignOutUrl="/sign-in" />
            </SignedIn>
          </>
        )}

        {/* Red status indicator */}
        <div className="h-2.5 w-2.5 bg-[var(--accent)] animate-pulse-dot" />
      </div>

      {/* Collaboration modal — rendered outside the flex row so it overlays the full viewport */}
      {showCollab && selectedProjectId && (
        <CollaborationModal
          taskId={selectedProjectId}
          onClose={() => setShowCollab(false)}
        />
      )}

      {/* Share modal — creates a public share link for the built app */}
      {showShareModal && selectedProjectId && (
        <ShareModal
          taskId={selectedProjectId}
          module="build"
          onClose={() => setShowShareModal(false)}
          onPublished={(shareUrl) => {
            setShowShareModal(false);
            // Copy the share link to clipboard for convenience
            navigator.clipboard.writeText(shareUrl).then(() => {
              setShareCopied(true);
              setTimeout(() => setShareCopied(false), 2000);
            }).catch(() => {});
          }}
        />
      )}
    </header>
  );
}
