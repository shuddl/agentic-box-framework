'use client';

import type { ChatMessage as ChatMessageType } from '@/types';
import BuildProgress from './BuildProgress';
import IntakePrdReview from './intake/IntakePrdReview';
import PhaseCheckpoint from './intake/PhaseCheckpoint';
import PostBuildCallout from './PostBuildCallout';
import StripeWrapper from './StripeWrapper';
import { completeHumanTask as completeHumanTaskApi, approvePlan as approvePlanApi, sendIntakeAction, createPaymentIntent } from '@/lib/api';
import { useStore } from '@/store';
import { useState, useEffect } from 'react';

interface ChatMessageProps {
  message: ChatMessageType;
}

export default function ChatMessage({ message }: ChatMessageProps) {
  const updateMessage = useStore((s) => s.updateMessage);
  const completeHumanTask = useStore((s) => s.completeHumanTask);
  const storePreviewUrl = useStore((s) => s.previewUrl);
  const [approving, setApproving] = useState(false);
  const [intakeSubmitting, setIntakeSubmitting] = useState(false);
  const [stripeClientSecret, setStripeClientSecret] = useState<string | null>(null);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [filesExpanded, setFilesExpanded] = useState(false);

  const priceCents = message.intakePriceCents ?? message.intakePrd?.priceCents;
  useEffect(() => {
    if (message.type !== 'intake_prd_review' || (!message.intakePrd && !message.intakeProposal) || message.approvalStatus === 'approved') return;
    if (stripeClientSecret || !priceCents) return;

    let cancelled = false;
    setPaymentLoading(true);
    createPaymentIntent(message.projectId, priceCents)
      .then((res) => {
        if (!cancelled) setStripeClientSecret(res.clientSecret);
      })
      .catch((err) => {
        // Payment intent may fail if Stripe is not configured — user can still approve without payment
        console.log('payment_intent_skipped', { projectId: message.projectId, error: String(err) });
      })
      .finally(() => {
        if (!cancelled) setPaymentLoading(false);
      });
    return () => { cancelled = true; };
  }, [message.type, message.intakePrd, message.intakeProposal, message.approvalStatus, message.projectId, priceCents, stripeClientSecret]);

  const handleApprove = async () => {
    if (!message.humanTask || approving) return;
    setApproving(true);
    try {
      await completeHumanTaskApi(message.humanTask.id);
      completeHumanTask(message.humanTask.id);
      updateMessage(message.projectId, message.id, { approvalStatus: 'approved' });
    } catch {
      // Error: allow retry
    } finally {
      // Always reset — if approval succeeded, the button stays disabled
      // via approvalStatus === 'approved', not the approving flag.
      setApproving(false);
    }
  };

  const handleIntakeApprove = async (
    paymentIntentId?: string,
    alignmentBlueprint?: import('@features/concierge/shared/types').VividAlignmentBlueprint
  ) => {
    setIntakeSubmitting(true);
    try {
      await sendIntakeAction(message.projectId, {
        type: 'approve',
        ...(paymentIntentId ? { paymentIntentId } : {}),
        ...(alignmentBlueprint ? { blueprint: alignmentBlueprint } : {}),
      });
      updateMessage(message.projectId, message.id, { approvalStatus: 'approved' });
    } catch {} finally {
      setIntakeSubmitting(false);
    }
  };

  const handleIntakeRevise = async (feedback: string) => {
    setIntakeSubmitting(true);
    try {
      // Consultative flow uses `note`; legacy pitch deck flow uses `feedback`
      await sendIntakeAction(message.projectId, { type: 'revise', feedback, note: feedback });
      updateMessage(message.projectId, message.id, { approvalStatus: 'denied' });
    } catch {} finally {
      setIntakeSubmitting(false);
    }
  };

  const handleBuildApprove = async () => {
    setIntakeSubmitting(true);
    try {
      await sendIntakeAction(message.projectId, { type: 'build_approve' });
      updateMessage(message.projectId, message.id, { approvalStatus: 'approved' });
    } catch {} finally {
      setIntakeSubmitting(false);
    }
  };

  const handlePhaseApprove = async () => {
    setIntakeSubmitting(true);
    try {
      await sendIntakeAction(message.projectId, { type: 'phase_approve' });
      updateMessage(message.projectId, message.id, { approvalStatus: 'approved' });
    } catch {} finally {
      setIntakeSubmitting(false);
    }
  };

  const handlePhaseRevise = async (feedback: string) => {
    setIntakeSubmitting(true);
    try {
      await sendIntakeAction(message.projectId, { type: 'phase_revise', feedback });
      updateMessage(message.projectId, message.id, { approvalStatus: 'denied' });
    } catch {} finally {
      setIntakeSubmitting(false);
    }
  };

  // User message — right-aligned, hard border
  if (message.type === 'user') {
    return (
      <div className="animate-message-enter flex justify-end">
        <div className="max-w-[80%] border-2 border-[var(--border-strong)] bg-[var(--bg-secondary)] px-4 py-3">
          <p className="text-sm text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">{message.content}</p>
        </div>
      </div>
    );
  }

  // Error message
  if (message.type === 'error') {
    return (
      <div className="animate-message-enter flex justify-start">
        <div className="max-w-[85%] border-l-2 border-[var(--error)] bg-[var(--error-soft)] px-4 py-3">
          <span className="type-accent-label block mb-1 text-[var(--error)]" style={{ fontSize: '9px' }}>Error</span>
          <p className="text-sm text-[var(--text-primary)]">{message.content}</p>
        </div>
      </div>
    );
  }

  // Version / preview message — centered structural stamp
  if (message.type === 'version') {
    const changedFiles = message.changedFiles;
    return (
      <div className="animate-message-enter flex flex-col items-center py-3 gap-1">
        <div className="flex items-center gap-3 border border-[var(--border)] px-4 py-2">
          <div className="h-2 w-2 bg-[var(--success)]" />
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-secondary)]">
            {message.versionLabel || 'Preview ready'}
          </span>
          {message.previewUrl && (
            <a
              href={message.previewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--accent)] transition-colors hover:text-[var(--accent-hover)]"
            >
              Open
            </a>
          )}
          {changedFiles && changedFiles.length > 0 && (
            <button
              onClick={() => setFilesExpanded(!filesExpanded)}
              className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition-colors"
            >
              {changedFiles.length} file{changedFiles.length !== 1 ? 's' : ''} {filesExpanded ? '▴' : '▾'}
            </button>
          )}
        </div>
        {changedFiles && changedFiles.length > 0 && filesExpanded && (
          <div className="w-full max-w-md border border-[var(--border)] bg-[#0a0a0a] px-3 py-2">
            <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)] block mb-1">
              Files changed
            </span>
            <ul className="space-y-0.5">
              {changedFiles.map((file, i) => (
                <li key={i} className="font-mono text-[10px] text-[var(--text-tertiary)]">
                  {file}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  // Approval message — structural card with action
  if (message.type === 'approval') {
    const approved = message.approvalStatus === 'approved';
    return (
      <div className="animate-message-enter flex justify-start">
        <div className="max-w-[85%] border-l-2 border-[var(--warning)] bg-[var(--warning-soft)] px-4 py-3 space-y-3">
          <div className="flex items-center gap-2">
            <div className="h-2 w-2 bg-[var(--warning)]" />
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--warning)]">
              Needs your input
            </span>
          </div>
          <p className="text-sm text-[var(--text-primary)] leading-relaxed">{message.content}</p>
          {message.humanTask?.reason && (
            <p className="font-mono text-[10px] text-[var(--text-tertiary)]">{message.humanTask.reason}</p>
          )}
          {!approved ? (
            <button
              onClick={handleApprove}
              disabled={approving}
              className="border-2 border-[var(--border-strong)] px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-primary)] transition-all hover:bg-[var(--text-primary)] hover:text-[var(--bg-primary)] disabled:opacity-40 active:scale-95"
            >
              {approving ? 'Approving...' : 'Approve'}
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <div className="h-3 w-3 bg-[var(--success)] flex items-center justify-center">
                <svg width="8" height="8" viewBox="0 0 10 10" fill="none">
                  <path d="M2 5.5L4 7.5L8 3" stroke="white" strokeWidth="1.5" strokeLinecap="square" />
                </svg>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--success)]">Approved</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Variants comparison
  if (message.type === 'variants' && message.variants) {
    return (
      <div className="animate-message-enter max-w-[90%]">
        <p className="mb-3 text-sm text-[var(--text-secondary)]">{message.content}</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {message.variants.map((v) => (
            <button
              key={v.id}
              onClick={() => {
                useStore.getState().setPreviewUrl(v.previewUrl);
                useStore.getState().setPreviewLoading(true);
              }}
              className="flex flex-col gap-2 border-2 border-[var(--border)] bg-[var(--bg-secondary)] p-3 text-left transition-all hover:border-[var(--border-strong)] active:scale-[0.98]"
            >
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--accent)]">
                {v.label}
              </span>
              <span className="text-sm font-medium text-[var(--text-primary)] line-clamp-2">
                {v.headline}
              </span>
              <span className="font-mono text-[10px] text-[var(--text-tertiary)]">
                {v.approach}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Intake: PRD review — consultative flow (proposal) or legacy flow (prd)
  if (message.type === 'intake_prd_review' && message.approvalStatus !== 'approved') {
    const hasProposal = !!message.intakeProposal;
    const hasPrd = !!message.intakePrd;
    if (!hasProposal && !hasPrd) return null;
    const priceCents = message.intakePriceCents ?? message.intakeProposal?.priceCents ?? message.intakePrd?.priceCents ?? 0;
    return (
      <div className="animate-message-enter flex justify-start relative">
        {paymentLoading && priceCents > 0 && (
          <div className="absolute top-3 right-3 flex items-center gap-1.5 z-10">
            <div className="h-1.5 w-1.5 bg-[var(--accent)] animate-pulse-dot" />
            <span className="font-mono text-[8px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
              Loading payment...
            </span>
          </div>
        )}
        <StripeWrapper clientSecret={stripeClientSecret ?? ''}>
          {hasProposal ? (
            <IntakePrdReview
              proposal={message.intakeProposal!}
              priceCents={priceCents}
              estimatedTokens={message.intakeProposal?.estimatedTokens ?? message.intakePrd?.estimatedTokens}
              onApprove={handleIntakeApprove}
              onRevise={handleIntakeRevise}
              isSubmitting={intakeSubmitting}
            />
          ) : (
            <IntakePrdReview
              prd={message.intakePrd!}
              priceCents={priceCents}
              estimatedTokens={message.intakePrd?.estimatedTokens}
              isSmartShortcut={message.intakeIsSmartShortcut}
              onApprove={handleIntakeApprove}
              onRevise={handleIntakeRevise}
              isSubmitting={intakeSubmitting}
            />
          )}
        </StripeWrapper>
      </div>
    );
  }

  // Build approval checkpoint — approve to start building
  if (message.type === 'build_approval' && message.buildApproval && message.approvalStatus !== 'approved') {
    return (
      <div className="animate-message-enter flex justify-start">
        <div className="w-full max-w-[520px] border-2 border-[var(--border)] bg-[var(--bg-secondary)] overflow-hidden">
          <div className="flex items-center gap-2 border-b-2 border-[var(--border)] px-4 py-3">
            <div className="h-2 w-2 bg-[var(--accent)]" />
            <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)]">
              Plan ready
            </span>
          </div>
          <div className="p-4 space-y-4">
            <p className="text-sm text-[var(--text-primary)]">{message.buildApproval.message}</p>
            {message.buildApproval.totalSteps > 0 && (
              <p className="font-mono text-[10px] text-[var(--text-tertiary)]">
                {message.buildApproval.totalSteps} steps planned
              </p>
            )}
            {message.buildApproval.steps && message.buildApproval.steps.length > 0 && (
              <ol className="space-y-1 border-t border-[var(--border)] pt-3">
                {message.buildApproval.steps.slice(0, 6).map((step, i) => (
                  <li key={i} className="flex gap-3 font-mono text-[10px] text-[var(--text-secondary)]">
                    <span className="text-[var(--text-tertiary)] shrink-0">{i + 1}.</span>
                    <span>{step.description}</span>
                  </li>
                ))}
                {message.buildApproval.steps.length > 6 && (
                  <li className="font-mono text-[9px] text-[var(--text-tertiary)]">
                    +{message.buildApproval.steps.length - 6} more steps...
                  </li>
                )}
              </ol>
            )}
            <button
              onClick={handleBuildApprove}
              disabled={intakeSubmitting}
              className="w-full border-2 border-[var(--border-strong)] bg-[var(--accent)] py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-white transition-all hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {intakeSubmitting ? 'Starting...' : 'Start Building'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Phase checkpoint
  if (message.type === 'phase_checkpoint' && message.phaseCheckpoint && message.approvalStatus !== 'approved') {
    return (
      <div className="animate-message-enter flex justify-start">
        <PhaseCheckpoint
          checkpoint={message.phaseCheckpoint}
          onApprove={handlePhaseApprove}
          onRevise={handlePhaseRevise}
          isSubmitting={intakeSubmitting}
        />
      </div>
    );
  }

  // Plan review card (plan_only mode)
  if (message.type === 'plan_review' && message.planReview) {
    const { plan, message: reviewMsg } = message.planReview;
    // GAP-004: Approve plan and continue building in the SAME project
    const handleApprovePlan = async () => {
      if (message.approvalStatus === 'approved') return;
      try {
        await approvePlanApi(message.projectId);
        updateMessage(message.projectId, message.id, { approvalStatus: 'approved' });
        // Stay on the same project — no navigation, no new task creation.
        // The DO will transition from plan_review to building and SSE will update the UI.
      } catch { /* ignore — user can retry */ }
    };
    return (
      <div className="animate-message-enter flex justify-start">
        <div className="w-full max-w-[520px] border-2 border-[var(--border)] bg-[var(--bg-secondary)] overflow-hidden">
          <div className="flex items-center gap-2 border-b-2 border-[var(--border)] px-4 py-3">
            <div className="h-2 w-2 bg-[var(--accent)]" />
            <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)]">
              Plan preview
            </span>
            <span className="ml-auto font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">
              No changes made yet
            </span>
          </div>
          <div className="p-4 space-y-3">
            <p className="font-mono text-[11px] text-[var(--text-secondary)]">
              {reviewMsg ?? 'Review your plan below.'}
            </p>
            <ol className="space-y-1.5">
              {plan.steps.map((step, i) => (
                <li key={i} className="flex gap-3 font-mono text-[11px] text-[var(--text-secondary)]">
                  <span className="text-[var(--text-tertiary)] shrink-0">{i + 1}.</span>
                  <span>{step.description}</span>
                </li>
              ))}
            </ol>
            {message.approvalStatus !== 'approved' ? (
              <div className="flex gap-2">
                <button
                  onClick={handleApprovePlan}
                  className="flex-1 border-2 border-[var(--border-strong)] bg-[var(--accent)] py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-white transition-all hover:bg-[var(--accent-hover)]"
                >
                  Approve and Build
                </button>
                <button
                  onClick={() => {
                    const feedback = prompt('What would you like changed?');
                    if (feedback?.trim()) {
                      sendIntakeAction(message.projectId, { type: 'revise', feedback, note: feedback }).catch(() => {});
                    }
                  }}
                  className="border-2 border-[var(--border)] px-4 py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                >
                  Request Changes
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <div className="h-2 w-2 bg-[var(--success)]" />
                <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--success)]">
                  Build started
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Build completion callout — shown when build finishes
  if (message.type === 'completion') {
    return (
      <div className="animate-message-enter">
        <PostBuildCallout taskId={message.projectId} previewUrl={storePreviewUrl} />
        {message.hasPdf && message.taskIdForPdf && (
          <div className="flex justify-start mt-2">
            <a
              href={`${process.env.NEXT_PUBLIC_API_URL}/api/tasks/${message.taskIdForPdf}/proposal-pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 border border-[var(--border)] bg-[var(--surface)] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
            >
              <span>↓</span>
              Download plan PDF
            </a>
          </div>
        )}
      </div>
    );
  }

  // Progress message (build checklist)
  if (message.type === 'progress' && message.steps) {
    return (
      <div className="animate-message-enter flex justify-start">
        <div className="max-w-[85%] border-l-2 border-[var(--border-strong)] px-4 py-3">
          <BuildProgress steps={message.steps} />
        </div>
      </div>
    );
  }

  // Assistant message — left-aligned, clean, no bubble
  return (
    <div className="animate-message-enter flex justify-start">
      <div className="max-w-[85%] px-4 py-2.5">
        <p className="text-sm text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">{message.content}</p>
        {message.hasPdf && message.taskIdForPdf && (
          <a
            href={`${process.env.NEXT_PUBLIC_API_URL}/api/tasks/${message.taskIdForPdf}/proposal-pdf`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-2 border border-[var(--border)] bg-[var(--surface)] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
          >
            <span>↓</span>
            Download your plan
          </a>
        )}
      </div>
    </div>
  );
}
