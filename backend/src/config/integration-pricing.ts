// backend/src/config/integration-pricing.ts

/**
 * AgentBox billing model: one-time build fee + flat $23/mo hosting.
 * All primitives (database, auth, files, jobs, email, AI, payments, real-time) included.
 * No per-primitive add-ons. No overage billing.
 */

// Re-export types needed by orchestrator for backwards compatibility
export type IntegrationType =
  | 'database'
  | 'auth_basic'
  | 'auth_social'
  | 'payments'
  | 'email_basic'
  | 'email_custom_domain'
  | 'file_storage_basic'
  | 'file_storage_extended'
  | 'sms'
  | 'external_api';

export interface IntegrationDef {
  type: IntegrationType;
  label: string;
  description: string;
  monthlyCents: number; // Always 0 — included in flat fee
  requiresUserKey: boolean;
  agentboxInfra: boolean;
  keyInstructions?: string;
}

export const MONTHLY_HOSTING_CENTS = 2300; // $23/mo flat — includes everything

export interface BuildPricing {
  buildFeeCents: number;
  monthlyHostingCents: number;
}

/**
 * Determine build fee based on complexity classification.
 */
export function calculateBuildFee(complexity: 'simple' | 'moderate' | 'complex'): number {
  switch (complexity) {
    case 'simple': return 4900;    // $49
    case 'moderate': return 9900;  // $99
    case 'complex': return 29900;  // $299
    default: return 9900;
  }
}

/**
 * Format pricing for display in proposals.
 */
export function formatPricing(pricing: BuildPricing): string {
  const buildFee = `$${(pricing.buildFeeCents / 100).toFixed(0)}`;
  const monthly = `$${(pricing.monthlyHostingCents / 100).toFixed(0)}/mo`;
  return `${buildFee} build fee + ${monthly} hosting (includes everything)`;
}

// --- Backwards-compatible exports ---
// These are still used by the orchestrator's classification/proposal flow.
// All monthlyCents are now 0 since everything is included in the flat fee.

export const INTEGRATION_CATALOG: Record<IntegrationType, IntegrationDef> = {
  database: {
    type: 'database',
    label: 'Cloud Database',
    description: 'Your data saved permanently — accessible from any device.',
    monthlyCents: 0,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  auth_basic: {
    type: 'auth_basic',
    label: 'Login (Email/Password)',
    description: 'Lock your app so only invited people can access it.',
    monthlyCents: 0,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  auth_social: {
    type: 'auth_social',
    label: 'Login (Google/GitHub)',
    description: 'Let users sign in with their Google or GitHub account.',
    monthlyCents: 0,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  payments: {
    type: 'payments',
    label: 'Payments (Stripe)',
    description: 'Accept credit card payments. Stripe transaction fees apply separately.',
    monthlyCents: 0,
    requiresUserKey: true,
    agentboxInfra: false,
    keyInstructions: 'Go to dashboard.stripe.com → Developers → API keys.',
  },
  email_basic: {
    type: 'email_basic',
    label: 'Email Notifications',
    description: 'Get emailed when things happen in your app. Up to 100/day.',
    monthlyCents: 0,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  email_custom_domain: {
    type: 'email_custom_domain',
    label: 'Custom Email Domain',
    description: 'Emails come from your domain instead of noreply@agentbox.app.',
    monthlyCents: 0,
    requiresUserKey: true,
    agentboxInfra: false,
    keyInstructions: 'Sign up at resend.com, add your domain, and copy your API key.',
  },
  file_storage_basic: {
    type: 'file_storage_basic',
    label: 'File Uploads (1 GB)',
    description: 'Upload images, documents, and files through your app.',
    monthlyCents: 0,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  file_storage_extended: {
    type: 'file_storage_extended',
    label: 'File Uploads (10 GB)',
    description: 'Extended storage for apps with heavy file usage.',
    monthlyCents: 0,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  sms: {
    type: 'sms',
    label: 'SMS & Voice (Twilio)',
    description: 'Send text messages or make calls. Twilio usage fees apply separately.',
    monthlyCents: 0,
    requiresUserKey: true,
    agentboxInfra: false,
    keyInstructions: 'Sign up at twilio.com → Console → Account SID and Auth Token.',
  },
  external_api: {
    type: 'external_api',
    label: 'External API Connector',
    description: 'Connect your app to a third-party service.',
    monthlyCents: 0,
    requiresUserKey: true,
    agentboxInfra: false,
    keyInstructions: 'Depends on the service — I will walk you through it.',
  },
};

/**
 * Given detected integration types, calculate total monthly add-on cost.
 * With flat pricing this always returns 0 (kept for backwards compatibility).
 */
export function calculateAddOnTotal(types: IntegrationType[]): number {
  return 0; // All included in flat $23/mo
}

/**
 * Format cents as "+$X/mo" or "Included" for zero-cost items.
 */
export function formatAddOnPrice(cents: number): string {
  return 'Included';
}
