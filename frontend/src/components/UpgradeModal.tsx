'use client';

/**
 * UpgradeModal — shown when a free user tries to use a Pro-gated feature.
 *
 * Props:
 *   reason: the error code from the backend ('PRO_REQUIRED' | 'SUBSCRIPTION_PAST_DUE' | 'SUBSCRIPTION_CANCELED')
 *   onUpgrade: navigates to /billing so the user can upgrade
 */

interface UpgradeModalProps {
  isOpen: boolean;
  reason: string;
  onClose: () => void;
  onUpgrade: () => void;
}

const COPY: Record<string, { title: string; body: string; cta: string }> = {
  PRO_REQUIRED: {
    title: 'Upgrade to Pro',
    body: 'Automation agents require a Pro plan ($49/mo). Upgrade to activate agents that run your business 24/7.',
    cta: 'Upgrade to Pro',
  },
  SUBSCRIPTION_PAST_DUE: {
    title: 'Payment required',
    body: 'Your subscription payment is past due. Update your payment method to continue.',
    cta: 'Update billing',
  },
  SUBSCRIPTION_CANCELED: {
    title: 'Subscription ended',
    body: 'Your subscription has been canceled. Resubscribe to re-activate your agents.',
    cta: 'Resubscribe',
  },
};

export function UpgradeModal({ isOpen, reason, onClose, onUpgrade }: UpgradeModalProps) {
  if (!isOpen) return null;

  const copy = COPY[reason] ?? COPY.PRO_REQUIRED;

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
      <div className="bg-[#111] border border-[#333] rounded-xl p-6 max-w-md w-full mx-4">
        <div className="flex items-start justify-between mb-4">
          <h2 className="text-white font-mono text-base font-semibold">{copy.title}</h2>
          <button
            onClick={onClose}
            className="text-[#666] hover:text-white transition-colors text-lg leading-none"
          >
            ×
          </button>
        </div>
        <p className="text-[#aaa] text-sm leading-relaxed mb-6">{copy.body}</p>
        <div className="flex gap-3">
          <button
            onClick={onUpgrade}
            className="flex-1 bg-[#22c55e] hover:bg-[#16a34a] text-black font-mono text-sm font-semibold py-2 px-4 rounded-lg transition-colors"
          >
            {copy.cta}
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 text-[#666] hover:text-white font-mono text-sm transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
