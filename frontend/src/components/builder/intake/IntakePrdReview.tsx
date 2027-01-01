'use client';

import { useState } from 'react';
import type { UserFacingProposal, CanonicalPrd } from '@/types';
import AlignmentBlueprint from '@features/concierge/frontend/AlignmentBlueprint';
import type { VividAlignmentBlueprint } from '@features/concierge/shared/types';

// Legacy props for pitch deck / PRD studio flows that still send a CanonicalPrd
interface LegacyProps {
  prd: CanonicalPrd;
  proposal?: never;
  summary?: string;
  priceCents: number;
  estimatedTokens?: number;
  isSmartShortcut?: boolean;
  onApprove: (paymentIntentId?: string, alignmentBlueprint?: VividAlignmentBlueprint) => void;
  onRevise: (feedback: string) => void;
  isSubmitting?: boolean;
}

// New consultative flow — shows user-facing proposal
interface ProposalProps {
  proposal: UserFacingProposal;
  prd?: never;
  summary?: string;
  priceCents: number;
  estimatedTokens?: number;
  isSmartShortcut?: boolean;
  onApprove: (paymentIntentId?: string, alignmentBlueprint?: VividAlignmentBlueprint) => void;
  onRevise: (feedback: string) => void;
  isSubmitting?: boolean;
}

type IntakePrdReviewProps = LegacyProps | ProposalProps;

function formatPrice(cents: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

export default function IntakePrdReview({
  prd,
  proposal,
  priceCents,
  estimatedTokens: estimatedTokensProp,
  onApprove,
  onRevise,
  isSubmitting,
}: IntakePrdReviewProps) {
  const [showRevise, setShowRevise] = useState(false);
  const [reviseNote, setReviseNote] = useState('');
  const integrationsEnabled = process.env.NEXT_PUBLIC_INTEGRATIONS_ENABLED !== 'false';
  void estimatedTokensProp;

  // Consultative flow — user-facing proposal
  if (proposal?.alignmentBlueprint) {
    return (
      <AlignmentBlueprint
        blueprint={proposal.alignmentBlueprint}
        isSubmitting={isSubmitting}
        onApprove={(alignmentBlueprint) => onApprove(undefined, alignmentBlueprint)}
        onRevise={onRevise}
      />
    );
  }

  if (proposal) {
    return (
      <div className="animate-intake-card-enter w-full max-w-[540px] border-2 border-[var(--border)] bg-[var(--bg-secondary)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-[var(--border)] px-4 py-3">
          <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)]">
            Your Plan
          </span>
          <div className="text-right">
            <span className="font-mono text-xs font-semibold text-[var(--accent)]">
              {formatPrice(priceCents)}
            </span>
            {proposal.specialistHours ? (
              <span className="block font-mono text-[9px] text-[var(--text-tertiary)] mt-0.5">
                {proposal.specialistHours} specialist hours
              </span>
            ) : null}
            <span className="block font-mono text-[9px] text-[var(--text-tertiary)] mt-0.5">
              Paid in full before work starts
            </span>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* Product name */}
          <h3 className="text-lg font-semibold text-[var(--text-primary)]">{proposal.productName}</h3>

          {proposal.deliverable && (
            <section className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Deliverable</div>
              <p className="text-sm leading-relaxed text-[var(--text-primary)]">{proposal.deliverable}</p>
            </section>
          )}

          {proposal.returnAt && (
            <section className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Return time</div>
              <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                {new Date(proposal.returnAt).toLocaleString('en-US', { timeZone: proposal.returnTimeZone || 'America/Los_Angeles' })} PT
              </p>
            </section>
          )}

          {proposal.acceptanceChecks && proposal.acceptanceChecks.length > 0 && (
            <section className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Acceptance checks</div>
              <ul className="space-y-1.5">
                {proposal.acceptanceChecks.map((item) => (
                  <li key={item} className="text-sm text-[var(--text-primary)]">{item}</li>
                ))}
              </ul>
            </section>
          )}

          {/* The Idea */}
          <section className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">The Idea</div>
            <p className="text-sm leading-relaxed text-[var(--text-primary)]">{proposal.theIdea}</p>
          </section>

          {/* Who It&apos;s For */}
          <section className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Who It&apos;s For</div>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{proposal.whoItsFor}</p>
          </section>

          {/* What It Does */}
          {proposal.whatItDoes.length > 0 && (
            <section className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">What It Does</div>
              <ul className="space-y-1.5">
                {proposal.whatItDoes.map((item, i) => (
                  <li key={i} className="flex gap-2 text-sm text-[var(--text-primary)]">
                    <span className="text-[var(--success)] mt-0.5 shrink-0">✓</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Workflow Before / After */}
          {(proposal.workflowBefore || proposal.workflowAfter) && (
            <section className="space-y-2">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Workflow</div>
              {proposal.workflowBefore && (
                <div className="flex gap-2 text-sm">
                  <span className="font-mono text-[10px] text-[var(--error)] mt-0.5 shrink-0 w-12">Before</span>
                  <span className="text-[var(--text-secondary)]">{proposal.workflowBefore}</span>
                </div>
              )}
              {proposal.workflowAfter && (
                <div className="flex gap-2 text-sm">
                  <span className="font-mono text-[10px] text-[var(--success)] mt-0.5 shrink-0 w-12">After</span>
                  <span className="text-[var(--text-primary)]">{proposal.workflowAfter}</span>
                </div>
              )}
            </section>
          )}

          {/* Core Features */}
          {proposal.coreFeatures && proposal.coreFeatures.length > 0 && (
            <section className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Core Features</div>
              <div className="flex flex-wrap gap-1.5">
                {proposal.coreFeatures.map((f, i) => (
                  <span key={i} className="border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                    {f}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Data Sources */}
          {proposal.dataSources && proposal.dataSources.length > 0 && (
            <section className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Data Sources</div>
              <div className="flex flex-wrap gap-1.5">
                {proposal.dataSources.map((d, i) => (
                  <span key={i} className="border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                    {d}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* What&apos;s Not Included */}
          {proposal.notIncluded.length > 0 && (
            <section className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">What&apos;s Not Included</div>
              <ul className="space-y-1">
                {proposal.notIncluded.map((n, i) => (
                  <li key={i} className="text-sm text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">{n.item}</span> — {n.reason}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* How We&apos;ll Build It */}
          {proposal.howWeWillBuildIt.length > 0 && (
            <section className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">How We&apos;ll Build It</div>
              <ol className="space-y-2">
                {proposal.howWeWillBuildIt.map((phase, i) => (
                  <li key={i} className="flex gap-3 text-sm">
                    <span className="font-mono text-[10px] text-[var(--text-tertiary)] mt-0.5 w-4 shrink-0">{i + 1}</span>
                    <span className="text-[var(--text-primary)]">{phase}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Integration Add-ons */}
          {integrationsEnabled && proposal.integrations && proposal.integrations.length > 0 && (
            <div className="border-t-2 border-[var(--border)] px-4 py-3 -mx-5">
              <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] mb-2 px-1">
                Integrations
              </div>
              <div className="space-y-2 px-1">
                {proposal.integrations.map((integration) => (
                  <div key={integration.type} className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="font-mono text-[11px] text-[var(--text-primary)]">
                        {integration.label}
                        {integration.requiresUserKey && (
                          <span className="ml-1.5 text-[9px] px-1 py-0.5 bg-[var(--bg-hover)] text-[var(--text-tertiary)] uppercase tracking-wider">
                            Key needed
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[10px] text-[var(--text-tertiary)] mt-0.5 leading-relaxed">
                        {integration.description}
                      </div>
                    </div>
                    <div className="shrink-0 font-mono text-[11px] font-semibold">
                      <span className="text-[var(--accent)]">Included</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between mt-3 pt-2 border-t border-[var(--border)] px-1">
                <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)]">
                  Monthly hosting
                </span>
                <span className="font-mono text-xs font-semibold text-[var(--accent)]">
                  $23/mo (everything included)
                </span>
              </div>
            </div>
          )}

          {/* What Success Looks Like */}
          {proposal.whatSuccessLooksLike && (
            <section className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">What Success Looks Like</div>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{proposal.whatSuccessLooksLike}</p>
            </section>
          )}

          {/* Risks */}
          {proposal.risks && proposal.risks.length > 0 && (
            <section className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Risks & Mitigations</div>
              <ul className="space-y-1.5">
                {proposal.risks.map((r, i) => (
                  <li key={i} className="text-sm text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">{r.risk}</span>
                    <span className="mx-1">&rarr;</span>
                    <span>{r.mitigation}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* MVP Scope */}
          {proposal.mvpScope && (
            <section className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">MVP Scope</div>
              <p className="text-sm leading-relaxed text-[var(--text-primary)] font-medium">{proposal.mvpScope}</p>
            </section>
          )}

          {/* Our Assumptions */}
          {proposal.ourAssumptions.length > 0 && (
            <section className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Our Assumptions</div>
              <ul className="space-y-1">
                {proposal.ourAssumptions.map((a, i) => (
                  <li key={i} className="text-sm italic text-[var(--text-secondary)]">{a}</li>
                ))}
              </ul>
            </section>
          )}

          {/* Next Steps */}
          {proposal.nextSteps && proposal.nextSteps.length > 0 && (
            <section className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Next Steps</div>
              <ol className="space-y-1">
                {proposal.nextSteps.map((s, i) => (
                  <li key={i} className="flex gap-2 text-sm">
                    <span className="font-mono text-[10px] text-[var(--text-tertiary)] mt-0.5 w-4 shrink-0">{i + 1}</span>
                    <span className="text-[var(--text-primary)]">{s}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Price + Actions */}
          <div className="border-t-2 border-[var(--border)] pt-4 space-y-3">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-xl font-bold text-[var(--text-primary)]">{formatPrice(priceCents)}</span>
              <span className="font-mono text-[10px] text-[var(--text-tertiary)] uppercase tracking-[0.1em]">paid in full</span>
            </div>

            {showRevise ? (
              <div className="space-y-2">
                <textarea
                  rows={3}
                  value={reviseNote}
                  onChange={(e) => setReviseNote(e.target.value)}
                  placeholder="What would you like to change? e.g. 'Add a mobile app version' or 'Remove the payments section'"
                  autoFocus
                  className="w-full resize-none border-2 border-[var(--border)] bg-[var(--bg-tertiary)] px-3 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--accent)] transition-colors"
                />
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      if (reviseNote.trim()) {
                        onRevise(reviseNote.trim());
                        setReviseNote('');
                        setShowRevise(false);
                      }
                    }}
                    disabled={!reviseNote.trim() || isSubmitting}
                    className="flex-1 border-2 border-[var(--border-strong)] bg-[var(--accent)] py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-white transition-all hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? 'Sending...' : 'Send changes'}
                  </button>
                  <button
                    onClick={() => { setShowRevise(false); setReviseNote(''); }}
                    className="border-2 border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  onClick={() => onApprove()}
                  disabled={isSubmitting}
                  className="flex-1 border-2 border-[var(--border-strong)] bg-[var(--accent)] py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-white transition-all hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? 'Starting work...' : 'Agree and pay'}
                </button>
                <button
                  onClick={() => setShowRevise(true)}
                  disabled={isSubmitting}
                  className="border-2 border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
                >
                  Request changes
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Legacy flow — CanonicalPrd (pitch deck, PRD studio, fallback)
  const legacyPrd = prd!;
  return (
    <LegacyPrdReview
      prd={legacyPrd}
      priceCents={priceCents}
      onApprove={onApprove}
      onRevise={onRevise}
      isSubmitting={isSubmitting}
    />
  );
}

// Kept for pitch deck / PRD studio which still sends CanonicalPrd
function LegacyPrdReview({
  prd,
  priceCents,
  onApprove,
  onRevise,
  isSubmitting,
}: {
  prd: CanonicalPrd;
  priceCents: number;
  onApprove: (paymentIntentId?: string) => void;
  onRevise: (feedback: string) => void;
  isSubmitting?: boolean;
}) {
  const [revising, setRevising] = useState(false);
  const [feedback, setFeedback] = useState('');

  return (
    <div className="animate-intake-card-enter w-full max-w-[520px] border-2 border-[var(--border)] bg-[var(--bg-secondary)] overflow-hidden">
      <div className="flex items-center justify-between border-b-2 border-[var(--border)] px-4 py-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)]">
          Plan ready for review
        </span>
        <span className="font-mono text-xs font-semibold text-[var(--accent)]">{formatPrice(priceCents)}</span>
      </div>
      <div className="p-4 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-[var(--text-primary)]">{prd.productName}</h3>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{prd.oneLiner}</p>
        </div>
        {prd.pages.length > 0 && (
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Pages</div>
            <div className="flex flex-wrap gap-1.5">
              {prd.pages.map((p) => (
                <span key={p.route} className="border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                  {p.name}
                </span>
              ))}
            </div>
          </div>
        )}
        <div className="border-2 border-[var(--accent)]/20 bg-[var(--accent-soft)] p-3">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-medium text-[var(--text-primary)]">Estimated build cost</span>
            <span className="font-mono text-lg font-bold text-[var(--accent)]">{formatPrice(priceCents)}</span>
          </div>
        </div>
        {revising && (
          <textarea rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="What would you like to change?" autoFocus
            className="w-full resize-none border-2 border-[var(--border)] bg-[var(--bg-tertiary)] px-3 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--accent)] transition-colors" />
        )}
        <div className="flex gap-2">
          {!revising ? (
            <>
              <button onClick={() => onApprove()} disabled={isSubmitting}
                className="flex-1 border-2 border-[var(--border-strong)] bg-[var(--accent)] py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-white transition-all hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed">
                {isSubmitting ? 'Starting build...' : 'Approve & Build'}
              </button>
              <button onClick={() => setRevising(true)} disabled={isSubmitting}
                className="border-2 border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] disabled:opacity-40">
                Request changes
              </button>
            </>
          ) : (
            <>
              <button onClick={() => { if (feedback.trim()) onRevise(feedback.trim()); }} disabled={!feedback.trim() || isSubmitting}
                className="flex-1 border-2 border-[var(--border-strong)] bg-[var(--accent)] py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-white transition-all hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed">
                {isSubmitting ? 'Sending...' : 'Send revision'}
              </button>
              <button onClick={() => { setRevising(false); setFeedback(''); }}
                className="border-2 border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]">
                Cancel
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
