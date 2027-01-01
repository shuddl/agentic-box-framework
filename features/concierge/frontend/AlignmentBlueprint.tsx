'use client';

/**
 * Vivid alignment document shown before payment.
 *
 * Assumptions:
 * - Swaps update amounts from stored integer-cent deltas with no extra network call.
 * - Toggles stay available until the buyer approves.
 */

import { useMemo, useState } from 'react';
import { applyAssumptionSwap } from '../shared/blueprint';
import { assertBuyerCopy, collectBlueprintLabels } from '../shared/jargon';
import type { VividAlignmentBlueprint } from '../shared/types';

interface AlignmentBlueprintProps {
  blueprint: VividAlignmentBlueprint;
  approved?: boolean;
  isSubmitting?: boolean;
  onApprove: (blueprint: VividAlignmentBlueprint) => void;
  onRevise: (feedback: string) => void;
}

function formatPrice(cents: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

export default function AlignmentBlueprint({
  blueprint,
  approved = false,
  isSubmitting,
  onApprove,
  onRevise,
}: AlignmentBlueprintProps) {
  const [current, setCurrent] = useState(blueprint);
  const [showRevise, setShowRevise] = useState(false);
  const [reviseNote, setReviseNote] = useState('');

  const labels = useMemo(() => collectBlueprintLabels(current), [current]);
  assertBuyerCopy([
    ...labels,
    'Alignment document',
    'Not Included',
    '3 included iterations',
    'Total Fixed Price',
    'First 50% due now to start work',
    'Second 50% charged automatically when we deliver',
    'Approve this plan',
    'Request changes',
  ]);

  return (
    <div className="animate-intake-card-enter w-full max-w-[640px] border-2 border-[var(--border)] bg-[var(--bg-secondary)] overflow-hidden">
      <div className="flex items-center justify-between border-b-2 border-[var(--border)] px-4 py-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)]">
          Alignment document
        </span>
        <span className="font-mono text-xs font-semibold text-[var(--accent)]">
          {formatPrice(current.totalPriceCents)}
        </span>
      </div>

      <div className="p-5 space-y-5">
        <section className="border border-[var(--border)] bg-[var(--bg-tertiary)] p-4 space-y-2">
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Preview</div>
          <h3 className="text-lg font-semibold text-[var(--text-primary)]">{current.businessName}</h3>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{current.previewHeadline}</p>
        </section>

        <section className="space-y-1.5">
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Included</div>
          <ul className="space-y-1.5">
            {current.deliverables.map((item) => (
              <li key={item.id} className="flex gap-2 text-sm text-[var(--text-primary)]">
                <span className="font-mono text-[10px] text-[var(--accent)] mt-0.5 shrink-0">{item.id}</span>
                <span>{item.label}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-1.5">
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Not Included</div>
          <ul className="space-y-1">
            {current.exclusions.map((item) => (
              <li key={item} className="text-sm text-[var(--text-secondary)]">{item}</li>
            ))}
          </ul>
        </section>

        <section className="space-y-2">
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Assumed choices</div>
          {current.assumedDefaults.map((item) => (
            <div key={item.id} className="border border-[var(--border)] p-3 space-y-2">
              <div className="text-sm font-medium text-[var(--text-primary)]">{item.label}</div>
              <p className="text-sm text-[var(--text-secondary)]">{item.choice}</p>
              {!approved && (
                <div className="flex flex-wrap gap-2">
                  {item.selectedSwapId && (
                    <button
                      type="button"
                      onClick={() => setCurrent((value) => applyAssumptionSwap(value, item.id, null))}
                      className="border border-[var(--border)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:border-[var(--border-hover)]"
                    >
                      Keep recommended
                    </button>
                  )}
                  {item.swaps.map((swap) => (
                    <button
                      key={swap.id}
                      type="button"
                      onClick={() => setCurrent((value) => applyAssumptionSwap(value, item.id, swap.id))}
                      className={`border px-2 py-1 text-xs ${
                        item.selectedSwapId === swap.id
                          ? 'border-[var(--accent)] text-[var(--text-primary)]'
                          : 'border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)]'
                      }`}
                    >
                      {swap.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </section>

        <p className="text-sm text-[var(--text-primary)]">{current.revisionsIncluded} included iterations</p>

        <section className="border-t-2 border-[var(--border)] pt-4 space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">Total Fixed Price</span>
            <span className="font-mono text-xl font-bold text-[var(--text-primary)]">{formatPrice(current.totalPriceCents)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-[var(--text-secondary)]">First 50% due now to start work</span>
            <span className="font-mono text-sm text-[var(--text-primary)]">{formatPrice(current.firstMilestoneCents)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-[var(--text-secondary)]">Second 50% charged automatically when we deliver</span>
            <span className="font-mono text-sm text-[var(--text-primary)]">{formatPrice(current.secondMilestoneCents)}</span>
          </div>
        </section>

        {showRevise ? (
          <div className="space-y-2">
            <textarea
              rows={3}
              value={reviseNote}
              onChange={(event) => setReviseNote(event.target.value)}
              placeholder="What would you like to change?"
              autoFocus
              className="w-full resize-none border-2 border-[var(--border)] bg-[var(--bg-tertiary)] px-3 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--accent)]"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  if (reviseNote.trim()) {
                    onRevise(reviseNote.trim());
                    setReviseNote('');
                    setShowRevise(false);
                  }
                }}
                disabled={!reviseNote.trim() || isSubmitting}
                className="flex-1 border-2 border-[var(--border-strong)] bg-[var(--accent)] py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-white disabled:opacity-40"
              >
                {isSubmitting ? 'Sending...' : 'Send changes'}
              </button>
              <button
                type="button"
                onClick={() => { setShowRevise(false); setReviseNote(''); }}
                className="border-2 border-[var(--border)] px-4 py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-[var(--text-secondary)]"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onApprove(current)}
              disabled={isSubmitting || approved}
              className="flex-1 border-2 border-[var(--border-strong)] bg-[var(--accent)] py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-white disabled:opacity-40"
            >
              {approved ? 'Plan approved' : isSubmitting ? 'Starting work...' : 'Approve this plan'}
            </button>
            {!approved && (
              <button
                type="button"
                onClick={() => setShowRevise(true)}
                disabled={isSubmitting}
                className="border-2 border-[var(--border)] px-4 py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-[var(--text-secondary)] disabled:opacity-40"
              >
                Request changes
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
