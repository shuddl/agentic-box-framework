/**
 * Shared types for the custom domain verification feature.
 *
 * These types are used by both the backend verification service and
 * any frontend UI that displays domain verification status.
 */

export type DomainStatus = 'pending_verification' | 'verified' | 'failed';

export interface CustomDomainConfig {
  id: string;
  taskId: string;
  domain: string;
  status: DomainStatus;
  previewId: string | null;
  dnsInstructions: DnsInstruction[];
  verifiedAt: string | null;
  lastCheckAt: string | null;
  checkAttempts: number;
  createdAt: string;
}

export interface DnsInstruction {
  type: 'CNAME';
  name: string;
  value: string;
  ttl: number;
}

export interface VerificationResult {
  domain: string;
  verified: boolean;
  cnameTarget: string | null;
  error: string | null;
}

export interface VerificationBatchResult {
  verified: string[];
  failed: string[];
  pending: string[];
}
