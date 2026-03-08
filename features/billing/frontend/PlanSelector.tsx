'use client';

// Assumptions:
// - Plans: free ($0) | pro ($49/mo) | team ($149/mo, 5 seats) | business ($399/mo, 20 seats)
// - "Business" tier uses "Contact Sales" rather than self-serve checkout.
// - Currently highlighted card uses the green accent border (#22c55e).
// - Upgrade flow for self-serve plans is handled by onUpgrade callback (caller
//   decides whether to open Stripe, show a modal, etc.).

interface PlanFeature {
  text: string;
}

interface PlanDef {
  id: string;
  name: string;
  price: string;
  period: string;
  features: PlanFeature[];
  cta: string;
  ctaType: 'current' | 'upgrade' | 'sales';
}

const PLANS: PlanDef[] = [
  {
    id: 'free',
    name: 'Free',
    price: '$0',
    period: 'forever',
    features: [
      { text: '3 builds per month' },
      { text: 'No agents' },
      { text: 'No custom domain' },
      { text: 'Community support' },
    ],
    cta: 'Current Plan',
    ctaType: 'current',
  },
  {
    id: 'pro',
    name: 'Pro',
    price: '$49',
    period: 'per month',
    features: [
      { text: 'Unlimited builds' },
      { text: '10 active agents' },
      { text: 'Custom domain' },
      { text: 'Marketplace selling' },
      { text: 'Priority support' },
    ],
    cta: 'Upgrade to Pro',
    ctaType: 'upgrade',
  },
  {
    id: 'team',
    name: 'Team',
    price: '$149',
    period: 'per month',
    features: [
      { text: 'Everything in Pro' },
      { text: '5 seats' },
      { text: 'Team workspaces' },
      { text: 'Shared projects' },
      { text: 'Priority support' },
    ],
    cta: 'Upgrade to Team',
    ctaType: 'upgrade',
  },
  {
    id: 'business',
    name: 'Business',
    price: '$399',
    period: 'per month',
    features: [
      { text: 'Everything in Team' },
      { text: '20 seats' },
      { text: 'SSO / SAML' },
      { text: 'Custom app branding' },
      { text: 'Dedicated support' },
    ],
    cta: 'Contact Sales',
    ctaType: 'sales',
  },
];

const PLAN_ORDER = ['free', 'pro', 'team', 'business'];

function isDowngrade(currentPlan: string, targetPlan: string): boolean {
  return PLAN_ORDER.indexOf(targetPlan) < PLAN_ORDER.indexOf(currentPlan);
}

interface Props {
  currentPlan: string;
  onUpgrade: (plan: string) => void;
  /** When true, all upgrade/downgrade buttons are disabled (e.g. during checkout redirect). */
  disabled?: boolean;
}

export default function PlanSelector({ currentPlan, onUpgrade, disabled = false }: Props) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {PLANS.map((plan) => {
        const isCurrent = plan.id === currentPlan;
        const isDowngradeTarget = isDowngrade(currentPlan, plan.id);

        return (
          <div
            key={plan.id}
            className={`
              flex flex-col rounded-lg border p-6 transition-all
              bg-[var(--bg-secondary)]
              ${isCurrent
                ? 'border-[#22c55e] shadow-[0_0_0_1px_#22c55e]'
                : 'border-[var(--border)] hover:border-[var(--border-strong)]'
              }
            `}
          >
            {/* Header */}
            <div className="mb-4">
              <div className="flex items-center justify-between mb-1">
                <h3 className="font-mono text-sm font-semibold uppercase tracking-[0.15em] text-[var(--text-primary)]">
                  {plan.name}
                </h3>
                {isCurrent && (
                  <span className="font-mono text-[9px] uppercase tracking-[0.1em] px-1.5 py-0.5 bg-[#22c55e] text-black">
                    Active
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-bold text-[var(--text-primary)]">{plan.price}</span>
                <span className="text-xs text-[var(--text-muted)]">{plan.period}</span>
              </div>
            </div>

            {/* Features */}
            <ul className="flex-1 space-y-2 mb-6">
              {plan.features.map((f, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-[var(--text-secondary)]">
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 12 12"
                    fill="none"
                    className="mt-0.5 shrink-0 text-[#22c55e]"
                  >
                    <path
                      d="M2 6l3 3 5-5"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="square"
                    />
                  </svg>
                  {f.text}
                </li>
              ))}
            </ul>

            {/* CTA */}
            {plan.ctaType === 'current' || isCurrent ? (
              <button
                disabled
                className="w-full py-2 rounded font-mono text-[11px] uppercase tracking-[0.15em] border border-[var(--border)] text-[var(--text-muted)] cursor-not-allowed opacity-60"
              >
                Current Plan
              </button>
            ) : plan.ctaType === 'sales' ? (
              <a
                href="mailto:support@box.j--a.net?subject=AgentBox%20Business%20Plan"
                className="block w-full py-2 text-center rounded font-mono text-[11px] uppercase tracking-[0.15em] border border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-colors"
              >
                {plan.cta}
              </a>
            ) : isDowngradeTarget ? (
              <button
                onClick={() => onUpgrade(plan.id)}
                disabled={disabled}
                className="w-full py-2 rounded font-mono text-[11px] uppercase tracking-[0.15em] border border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-secondary)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {disabled ? 'Redirecting…' : 'Downgrade'}
              </button>
            ) : (
              <button
                onClick={() => onUpgrade(plan.id)}
                disabled={disabled}
                className="w-full py-2 rounded font-mono text-[11px] uppercase tracking-[0.15em] bg-[#22c55e] text-black font-medium hover:bg-[#16a34a] transition-colors active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {disabled ? 'Redirecting…' : plan.cta}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
