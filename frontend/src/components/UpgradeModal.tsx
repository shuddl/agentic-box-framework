'use client';

/**
 * UpgradeModal — shown when a free user tries to use a paid feature.
 *
 * Props:
 *   reason: the error code from the backend ('PAYMENT_REQUIRED' | 'PRO_REQUIRED')
 *   onUpgrade: navigates to /billing so the user can start a paid build
 */

interface UpgradeModalProps {
  isOpen: boolean;
  reason: string;
  onClose: () => void;
  onUpgrade: () => void;
}

const COPY: Record<string, { title: string; body: string; cta: string }> = {
  PAYMENT_REQUIRED: {
    title: 'Paid build required',
    body: 'This feature requires a completed paid build. Start a build to unlock automation agents, custom domains, and more.',
    cta: 'Start a build',
  },
  PRO_REQUIRED: {
    title: 'Paid build required',
    body: 'Complete a paid build to unlock this feature.',
    cta: 'Start a build',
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
