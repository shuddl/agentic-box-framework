'use client';

import type { ChatMessage as ChatMessageType, IntakeAnswer } from '@/types';
import BuildProgress from './BuildProgress';
import IntakeQuestionCard from './intake/IntakeQuestionCard';
import IntakePrdReview from './intake/IntakePrdReview';
import PhaseCheckpoint from './intake/PhaseCheckpoint';
import StripeWrapper from './StripeWrapper';
import { completeHumanTask as completeHumanTaskApi, sendIntakeAction, createPaymentIntent } from '@/lib/api';
import { useStore } from '@/store';
import { useState, useEffect } from 'react';

interface ChatMessageProps {
  message: ChatMessageType;
}

export default function ChatMessage({ message }: ChatMessageProps) {
  const updateMessage = useStore((s) => s.updateMessage);
  const completeHumanTask = useStore((s) => s.completeHumanTask);
  const [approving, setApproving] = useState(false);
  const [intakeSubmitting, setIntakeSubmitting] = useState(false);
  const [stripeClientSecret, setStripeClientSecret] = useState<string | null>(null);

  // Fetch Stripe PaymentIntent when intake_prd_review card mounts
  const priceCents = message.intakePriceCents ?? message.intakePrd?.priceCents;
  useEffect(() => {
    if (message.type !== 'intake_prd_review' || !message.intakePrd || message.approvalStatus === 'approved') return;
    if (stripeClientSecret || !priceCents) return;

    let cancelled = false;
    createPaymentIntent(message.projectId, priceCents)
      .then((res) => {
        if (!cancelled) setStripeClientSecret(res.clientSecret);
      })
      .catch(() => {
        // Payment intent creation failed — user can still approve without Stripe
      });
    return () => { cancelled = true; };
  }, [message.type, message.intakePrd, message.approvalStatus, message.projectId, priceCents, stripeClientSecret]);

  const handleApprove = async () => {
    if (!message.humanTask || approving) return;
    setApproving(true);
    try {
      await completeHumanTaskApi(message.humanTask.id);
      completeHumanTask(message.humanTask.id);
      updateMessage(message.projectId, message.id, { approvalStatus: 'approved' });
    } catch {
      setApproving(false);
    }
  };

  const handleIntakeAnswers = async (answers: IntakeAnswer[]) => {
    setIntakeSubmitting(true);
    try {
      await sendIntakeAction(message.projectId, { type: 'answers', answers });
      updateMessage(message.projectId, message.id, { approvalStatus: 'approved' });
    } catch {
      // Keep visible
    } finally {
      setIntakeSubmitting(false);
    }
  };

  const handleIntakeApprove = async (paymentIntentId?: string) => {
    setIntakeSubmitting(true);
    try {
      await sendIntakeAction(message.projectId, {
        type: 'approve',
        ...(paymentIntentId ? { paymentIntentId } : {}),
      });
      updateMessage(message.projectId, message.id, { approvalStatus: 'approved' });
    } catch {
      // Keep visible
    } finally {
      setIntakeSubmitting(false);
    }
  };

  const handleIntakeRevise = async (feedback: string) => {
    setIntakeSubmitting(true);
    try {
      await sendIntakeAction(message.projectId, { type: 'revise', feedback });
      updateMessage(message.projectId, message.id, { approvalStatus: 'denied' });
    } catch {
      // Keep visible
    } finally {
      setIntakeSubmitting(false);
    }
  };

  const handlePhaseApprove = async () => {
    setIntakeSubmitting(true);
    try {
      await sendIntakeAction(message.projectId, { type: 'phase_approve' });
      updateMessage(message.projectId, message.id, { approvalStatus: 'approved' });
    } catch {
      // Keep visible
    } finally {
      setIntakeSubmitting(false);
    }
  };

  const handlePhaseRevise = async (feedback: string) => {
    setIntakeSubmitting(true);
    try {
      await sendIntakeAction(message.projectId, { type: 'phase_revise', feedback });
      updateMessage(message.projectId, message.id, { approvalStatus: 'denied' });
    } catch {
      // Keep visible
    } finally {
      setIntakeSubmitting(false);
    }
  };

  // User message
  if (message.type === 'user') {
    return (
      <div className="animate-message-enter flex justify-end">
        <div className="max-w-[80%] rounded-2xl rounded-br-md bg-[var(--accent-soft)] border border-[var(--accent)]/20 px-4 py-2.5">
          <p className="text-sm text-[var(--text-primary)] whitespace-pre-wrap">{message.content}</p>
        </div>
      </div>
    );
  }

  // Error message
  if (message.type === 'error') {
    return (
      <div className="animate-message-enter flex justify-start">
        <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-[var(--error-soft)] border border-[var(--error)]/20 px-4 py-2.5">
          <p className="text-sm text-[var(--error)]">{message.content}</p>
        </div>
      </div>
    );
  }

  // Version / preview message
  if (message.type === 'version') {
    return (
      <div className="animate-message-enter flex justify-center py-2">
        <div className="flex items-center gap-2 rounded-full bg-[var(--surface)] border border-[var(--border)] px-4 py-1.5">
          <div className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
          <span className="text-xs text-[var(--text-secondary)]">
            {message.versionLabel || 'Preview ready'}
          </span>
          {message.previewUrl && (
            <a
              href={message.previewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-[var(--accent)] hover:underline"
            >
              Open
            </a>
          )}
        </div>
      </div>
    );
  }

  // Approval message
  if (message.type === 'approval') {
    const approved = message.approvalStatus === 'approved';
    return (
      <div className="animate-message-enter flex justify-start">
        <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-[var(--warning-soft)] border border-[var(--warning)]/20 px-4 py-3 space-y-2">
          <div className="flex items-center gap-2">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="text-[var(--warning)]">
              <circle cx="7" cy="7" r="6" stroke="currentColor" strokeWidth="1.2" />
              <path d="M7 4v3M7 9h.01" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
            <span className="text-xs font-medium text-[var(--warning)]">Needs your input</span>
          </div>
          <p className="text-sm text-[var(--text-primary)]">{message.content}</p>
          {message.humanTask?.reason && (
            <p className="text-xs text-[var(--text-secondary)]">{message.humanTask.reason}</p>
          )}
          {!approved ? (
            <button
              onClick={handleApprove}
              disabled={approving}
              className="mt-1 rounded-lg bg-[var(--accent)] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {approving ? 'Approving...' : 'Approve'}
            </button>
          ) : (
            <div className="flex items-center gap-1.5 mt-1">
              <div className="h-3.5 w-3.5 rounded-full bg-[var(--success)] flex items-center justify-center">
                <svg width="8" height="8" viewBox="0 0 10 10" fill="none">
                  <path d="M2 5.5L4 7.5L8 3" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <span className="text-xs text-[var(--success)]">Approved</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Variants comparison (growth engine)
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
              className="flex flex-col gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] p-3 text-left transition-all hover:border-[var(--accent)] hover:shadow-md"
            >
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                {v.label}
              </span>
              <span className="text-sm font-medium text-[var(--text-primary)] line-clamp-2">
                {v.headline}
              </span>
              <span className="text-xs text-[var(--text-tertiary)]">
                {v.approach}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Intake: questions round
  if (message.type === 'intake_question' && message.intakeQuestions && message.approvalStatus !== 'approved') {
    return (
      <div className="animate-message-enter flex justify-start">
        <IntakeQuestionCard
          questions={message.intakeQuestions}
          round={message.intakeRound ?? 1}
          totalRounds={message.intakeTotalRounds ?? 1}
          progress={message.content || undefined}
          onSubmit={handleIntakeAnswers}
          isSubmitting={intakeSubmitting}
        />
      </div>
    );
  }

  // Intake: PRD review + price gate
  if (message.type === 'intake_prd_review' && message.intakePrd && message.approvalStatus !== 'approved') {
    return (
      <div className="animate-message-enter flex justify-start">
        <StripeWrapper clientSecret={stripeClientSecret ?? ''}>
          <IntakePrdReview
            prd={message.intakePrd}
            priceCents={message.intakePriceCents ?? message.intakePrd.priceCents}
            isSmartShortcut={message.intakeIsSmartShortcut}
            clientSecret={stripeClientSecret ?? undefined}
            onApprove={handleIntakeApprove}
            onRevise={handleIntakeRevise}
            isSubmitting={intakeSubmitting}
          />
        </StripeWrapper>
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

  // Progress message (build checklist)
  if (message.type === 'progress' && message.steps) {
    return (
      <div className="animate-message-enter flex justify-start">
        <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-[var(--surface)] px-4 py-3">
          <BuildProgress steps={message.steps} />
        </div>
      </div>
    );
  }

  // Assistant message (default)
  return (
    <div className="animate-message-enter flex justify-start">
      <div className="max-w-[85%] rounded-2xl rounded-bl-md px-4 py-2.5">
        <p className="text-sm text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">{message.content}</p>
      </div>
    </div>
  );
}
