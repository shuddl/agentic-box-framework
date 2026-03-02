// backend/src/config/integration-pricing.ts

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
  monthlyCents: number;
  requiresUserKey: boolean;
  agentboxInfra: boolean;
  keyInstructions?: string;
}

export const INTEGRATION_CATALOG: Record<IntegrationType, IntegrationDef> = {
  database: {
    type: 'database',
    label: 'Cloud Database',
    description: 'Your data saved permanently on the server — accessible from any device, survives browser clears.',
    monthlyCents: 1900,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  auth_basic: {
    type: 'auth_basic',
    label: 'Login (Email/Password)',
    description: 'Lock your app so only people you invite can access it.',
    monthlyCents: 0,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  auth_social: {
    type: 'auth_social',
    label: 'Login (Google/GitHub)',
    description: 'Let users sign in with their Google or GitHub account.',
    monthlyCents: 900,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  payments: {
    type: 'payments',
    label: 'Payments (Stripe)',
    description: 'Accept credit card payments. Stripe transaction fees (2.9% + 30¢) apply separately.',
    monthlyCents: 2900,
    requiresUserKey: true,
    agentboxInfra: false,
    keyInstructions: 'Go to dashboard.stripe.com → Developers → API keys. Copy your Publishable key and Secret key.',
  },
  email_basic: {
    type: 'email_basic',
    label: 'Email Notifications',
    description: 'Get emailed when things happen in your app (form submissions, status changes). Up to 100/day.',
    monthlyCents: 0,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  email_custom_domain: {
    type: 'email_custom_domain',
    label: 'Custom Email Domain',
    description: 'Emails come from your domain (notifications@yourcompany.com) instead of noreply@agentbox.app.',
    monthlyCents: 1900,
    requiresUserKey: true,
    agentboxInfra: false,
    keyInstructions: 'Sign up at resend.com, add your domain, and copy your API key from the dashboard.',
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
    monthlyCents: 900,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  sms: {
    type: 'sms',
    label: 'SMS & Voice (Twilio)',
    description: 'Send text messages or make calls from your app. Twilio usage fees apply separately.',
    monthlyCents: 1900,
    requiresUserKey: true,
    agentboxInfra: false,
    keyInstructions: 'Sign up at twilio.com → Console → Account SID and Auth Token on the dashboard.',
  },
  external_api: {
    type: 'external_api',
    label: 'External API Connector',
    description: 'Connect your app to a third-party service (Google Sheets, Airtable, weather data, etc.).',
    monthlyCents: 900,
    requiresUserKey: true,
    agentboxInfra: false,
    keyInstructions: 'Depends on the service — I will walk you through it when we get there.',
  },
};

/**
 * Given detected integration types, calculate total monthly add-on cost in cents.
 */
export function calculateAddOnTotal(types: IntegrationType[]): number {
  return types.reduce((sum, t) => sum + (INTEGRATION_CATALOG[t]?.monthlyCents ?? 0), 0);
}

/**
 * Format cents as "+$X/mo" or "Included" for zero-cost items.
 */
export function formatAddOnPrice(cents: number): string {
  if (cents === 0) return 'Included';
  return `+$${(cents / 100).toFixed(0)}/mo`;
}
