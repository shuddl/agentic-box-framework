import type { DomainStatus } from '../shared/types';

/**
 * Labels for the custom-domain verification states written by the DNS verifier.
 * The settings panel reads these so a pending, verified, or failed check has one name.
 * Customer domains CNAME to preview.box.spencers.app.
 */
export const CUSTOM_DOMAIN_STATUS_LABELS: Record<DomainStatus, { label: string; color: string }> = {
  pending_verification: { label: 'Pending Verification', color: 'var(--warning, #f59e0b)' },
  verified: { label: 'Verified', color: 'var(--accent, #22c55e)' },
  failed: { label: 'Failed', color: 'var(--error, #ef4444)' },
};
