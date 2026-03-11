'use client';

import { useState } from 'react';
import { createAddonCheckout } from '@/lib/api';

interface AddOn {
  id: 'custom-domain' | 'real-database' | 'payments';
  label: string;
  description: string;
  priceCents: number;
}

const AVAILABLE_ADDONS: AddOn[] = [
  { id: 'custom-domain', label: 'Custom Domain', description: 'Use your own domain instead of *.agentbox.app', priceCents: 1900 },
  { id: 'real-database', label: 'Persistent Database', description: 'Cloud database that survives redeployments', priceCents: 2900 },
  { id: 'payments', label: 'Stripe Payments', description: 'Accept payments in your app (Stripe fees apply)', priceCents: 4900 },
];

export default function AddOnCards({ taskId }: { taskId: string }) {
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handlePurchase = async (addonId: AddOn['id']) => {
    setLoading(addonId);
    setError(null);
    try {
      const { checkoutUrl } = await createAddonCheckout(taskId, addonId);
      console.log('[addon] checkout_redirect', { addonId, taskId });
      window.location.href = checkoutUrl;
    } catch (err) {
      setError('Failed to start checkout. Try again.');
      console.error('[addon] checkout_error', { addonId, taskId, error: err });
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="space-y-2">
      <h3 className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
        Add-Ons
      </h3>
      {error && (
        <p className="text-xs text-red-400">{error}</p>
      )}
      <div className="grid grid-cols-1 gap-2">
        {AVAILABLE_ADDONS.map((addon) => (
          <div
            key={addon.id}
            className="flex items-center justify-between border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
          >
            <div>
              <span className="text-sm text-[var(--text-primary)]">{addon.label}</span>
              <span className="block text-[10px] text-[var(--text-tertiary)]">{addon.description}</span>
            </div>
            <button
              onClick={() => handlePurchase(addon.id)}
              disabled={loading === addon.id}
              className="shrink-0 font-mono text-[10px] uppercase tracking-[0.1em] px-3 py-1.5 border border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition-colors disabled:opacity-50"
            >
              {loading === addon.id ? '...' : `$${(addon.priceCents / 100).toFixed(0)}`}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
