'use client';

import { useState } from 'react';
import { CardElement } from '@stripe/react-stripe-js';
import type { CanonicalPrd } from '@/types';
import { useStripePayment } from '@/hooks/useStripePayment';
import { PHILOSOPHY_META } from './philosophyPreviews';

interface IntakePrdReviewProps {
  prd: CanonicalPrd;
  summary?: string;
  priceCents: number;
  isSmartShortcut?: boolean;
  clientSecret?: string;
  onApprove: (paymentIntentId?: string) => void;
  onRevise: (feedback: string) => void;
  isSubmitting?: boolean;
}

function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function IntakePrdReview({
  prd,
  priceCents,
  isSmartShortcut,
  clientSecret,
  onApprove,
  onRevise,
  isSubmitting,
}: IntakePrdReviewProps) {
  const [revising, setRevising] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [agreed, setAgreed] = useState(false);
  const { confirmPayment, error: cardError, processing } = useStripePayment();
  const [paymentIntentId, setPaymentIntentId] = useState<string | null>(null);

  const philosophyMeta = PHILOSOPHY_META[prd.designPhilosophy];

  return (
    <div className="animate-intake-card-enter w-full max-w-[520px] border-2 border-[var(--border)] bg-[var(--bg-secondary)] overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between border-b-2 border-[var(--border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="h-2 w-2 bg-[var(--success)]" />
          <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)]">
            {isSmartShortcut ? 'Quick plan ready' : 'Plan ready for review'}
          </span>
        </div>
        <span className="font-mono text-xs font-semibold text-[var(--accent)]">{formatPrice(priceCents)}</span>
      </div>

      <div className="p-4 space-y-4">
        {/* Product name + one-liner */}
        <div>
          <h3 className="text-base font-semibold text-[var(--text-primary)]">{prd.productName}</h3>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{prd.oneLiner}</p>
        </div>

        {/* Philosophy chip */}
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Design</span>
          <span className="border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--accent)]">
            {philosophyMeta?.label ?? prd.designPhilosophy}
          </span>
        </div>

        {/* Pages */}
        {prd.pages.length > 0 && (
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Pages</div>
            <div className="flex flex-wrap gap-1.5">
              {prd.pages.map((p) => (
                <span
                  key={p.route}
                  className="border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
                >
                  {p.name}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Phase gates */}
        {prd.phaseGates.length > 0 && (
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Build phases</div>
            <div className="space-y-1">
              {prd.phaseGates.map((gate) => (
                <div key={gate.phase} className="flex items-center gap-2">
                  <div className="flex h-4 w-4 shrink-0 items-center justify-center border border-[var(--border)] font-mono text-[9px] text-[var(--text-tertiary)]">
                    {gate.phase}
                  </div>
                  <span className="text-xs text-[var(--text-secondary)]">{gate.name}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Price agreement */}
        <div className="border-2 border-[var(--accent)]/20 bg-[var(--accent-soft)] p-3 space-y-2">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-medium text-[var(--text-primary)]">Estimated build cost</span>
            <span className="font-mono text-lg font-bold text-[var(--accent)]">{formatPrice(priceCents)}</span>
          </div>
          <p className="font-mono text-[10px] text-[var(--text-secondary)]">
            Based on ~{prd.estimatedTokens.toLocaleString()} tokens. You agree to this price before building starts.
          </p>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="h-3.5 w-3.5 accent-[var(--accent)] cursor-pointer"
            />
            <span className="font-mono text-[10px] text-[var(--text-secondary)]">
              I agree to pay {formatPrice(priceCents)} for this build
            </span>
          </label>
        </div>

        {/* Card element for Stripe payment */}
        {agreed && clientSecret && !paymentIntentId && (
          <div className="mt-3 border-2 border-[var(--border)] bg-[var(--bg-tertiary)] px-3 py-2.5">
            <CardElement options={{
              style: {
                base: {
                  color: 'var(--text-primary)',
                  fontSize: '14px',
                  '::placeholder': { color: 'var(--text-tertiary)' },
                }
              }
            }} />
            {cardError && <p className="mt-1.5 font-mono text-[10px] text-[var(--error)]">{cardError}</p>}
          </div>
        )}

        {/* Revision input */}
        {revising && (
          <div className="space-y-2">
            <textarea
              rows={3}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="What would you like to change?"
              autoFocus
              className="w-full resize-none border-2 border-[var(--border)] bg-[var(--bg-tertiary)] px-3 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--accent)] transition-colors"
            />
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-2">
          {!revising ? (
            <>
              <button
                onClick={async () => {
                  if (clientSecret && !paymentIntentId) {
                    const piId = await confirmPayment(clientSecret);
                    if (!piId) return;
                    setPaymentIntentId(piId);
                    onApprove(piId);
                  } else {
                    onApprove(paymentIntentId ?? undefined);
                  }
                }}
                disabled={!agreed || isSubmitting || processing}
                className="flex-1 border-2 border-[var(--border-strong)] bg-[var(--accent)] py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-white transition-all hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {processing ? 'Processing...' : isSubmitting ? 'Starting build...' : clientSecret && !paymentIntentId ? 'Pay & Build' : 'Approve & Build'}
              </button>
              <button
                onClick={() => setRevising(true)}
                disabled={isSubmitting}
                className="border-2 border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                Revise
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => {
                  if (feedback.trim()) onRevise(feedback.trim());
                }}
                disabled={!feedback.trim() || isSubmitting}
                className="flex-1 border-2 border-[var(--border-strong)] bg-[var(--accent)] py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-white transition-all hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Sending...' : 'Send revision'}
              </button>
              <button
                onClick={() => { setRevising(false); setFeedback(''); }}
                className="border-2 border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
