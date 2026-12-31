/**
 * Quote contract for every client request.
 * Price is specialist hours times the configured hourly rate.
 * Return time assumes capacity until that assumption is adjusted.
 */

export const REQUEST_TYPES = [
  'writing',
  'translation',
  'marketing',
  'data',
  'software',
  'ai',
  'design',
  'media',
  'admin',
  'support',
  'finance',
  'it',
  'engineering',
  'legal',
] as const;

export type RequestType = (typeof REQUEST_TYPES)[number];

export interface ClientQuote {
  restatedRequest: string;
  requestType: RequestType;
  deliverable: string;
  included: string[];
  excluded: string[];
  acceptanceChecks: string[];
  assumptions: string[];
  specialistHours: number;
  hourlyRateCents: number;
  priceCents: number;
  quotedAt: string;
  returnAt: string;
  returnTimeZone: 'America/Los_Angeles';
  paymentDue: 'full_upfront';
}

const TYPE_PATTERNS: Array<{ type: RequestType; pattern: RegExp }> = [
  { type: 'translation', pattern: /\b(translat|locali[sz]e|spanish|french|german|chinese)\b/i },
  { type: 'legal', pattern: /\b(contract|nda|terms of service|privacy policy|legal)\b/i },
  { type: 'finance', pattern: /\b(bookkeep|invoice|quickbooks|p&l|balance sheet|financial model|tax)\b/i },
  { type: 'support', pattern: /\b(customer service|support ticket|help desk|inbox replies)\b/i },
  { type: 'admin', pattern: /\b(data entry|virtual assistant|spreadsheet cleanup|schedule|sop)\b/i },
  { type: 'media', pattern: /\b(video|photo|podcast|3d|render|animation)\b/i },
  { type: 'design', pattern: /\b(logo|brand|graphic|ui design|figma|illustration)\b/i },
  { type: 'marketing', pattern: /\b(seo|ads|campaign|email sequence|copywriting|landing page)\b/i },
  { type: 'data', pattern: /\b(dataset|analytics|dashboard|csv|sql report|data clean)\b/i },
  { type: 'it', pattern: /\b(server|dns|network|devops|script|runbook|deploy)\b/i },
  { type: 'engineering', pattern: /\b(cad|drawing|specification|structural|mechanical)\b/i },
  { type: 'ai', pattern: /\b(machine learning|llm|prompt system|chatbot|model)\b/i },
  { type: 'writing', pattern: /\b(write|article|blog|resume|ghostwrit|edit|proofread|copy)\b/i },
  { type: 'software', pattern: /\b(app|website|software|api|booking|shopify|wordpress)\b/i },
];

export function isRequestType(value: string): value is RequestType {
  return (REQUEST_TYPES as readonly string[]).includes(value);
}

export function classifyRequest(instruction: string): RequestType {
  for (const entry of TYPE_PATTERNS) {
    if (entry.pattern.test(instruction)) return entry.type;
  }
  return 'writing';
}

export function parseHourlyRateCents(raw: string | undefined): number {
  const rate = Number(raw);
  if (!Number.isInteger(rate) || rate <= 0) {
    throw new Error('SPECIALIST_HOURLY_RATE_CENTS must be a positive integer before a quote can be priced.');
  }
  return rate;
}

export function priceFromHours(specialistHours: number, hourlyRateCents: number): number {
  if (!Number.isFinite(specialistHours) || specialistHours <= 0) {
    throw new Error('Specialist hours must be greater than zero.');
  }
  if (!Number.isInteger(hourlyRateCents) || hourlyRateCents <= 0) {
    throw new Error('Hourly rate must be a positive integer number of cents.');
  }
  return Math.max(100, Math.round(specialistHours * hourlyRateCents));
}

export function returnAtFromHours(quotedAt: Date, specialistHours: number): string {
  if (!Number.isFinite(specialistHours) || specialistHours <= 0) {
    throw new Error('Specialist hours must be greater than zero.');
  }
  const millis = specialistHours * 60 * 60 * 1000;
  return new Date(quotedAt.getTime() + millis).toISOString();
}

export function buildClientQuote(input: {
  restatedRequest: string;
  requestType?: string;
  deliverable: string;
  included: string[];
  excluded: string[];
  acceptanceChecks: string[];
  assumptions: string[];
  specialistHours: number;
  hourlyRateCents: number;
  quotedAt?: Date;
}): ClientQuote {
  const quotedAt = input.quotedAt ?? new Date();
  const requestType = input.requestType && isRequestType(input.requestType)
    ? input.requestType
    : classifyRequest(input.restatedRequest);
  const acceptanceChecks = input.acceptanceChecks.map((item) => item.trim()).filter(Boolean);
  if (!input.deliverable.trim()) throw new Error('Quote deliverable is required.');
  if (acceptanceChecks.length === 0) throw new Error('Quote needs at least one acceptance check.');

  return {
    restatedRequest: input.restatedRequest.trim(),
    requestType,
    deliverable: input.deliverable.trim(),
    included: input.included.map((item) => item.trim()).filter(Boolean),
    excluded: input.excluded.map((item) => item.trim()).filter(Boolean),
    acceptanceChecks,
    assumptions: input.assumptions.map((item) => item.trim()).filter(Boolean),
    specialistHours: input.specialistHours,
    hourlyRateCents: input.hourlyRateCents,
    priceCents: priceFromHours(input.specialistHours, input.hourlyRateCents),
    quotedAt: quotedAt.toISOString(),
    returnAt: returnAtFromHours(quotedAt, input.specialistHours),
    returnTimeZone: 'America/Los_Angeles',
    paymentDue: 'full_upfront',
  };
}

export function paymentMatchesQuote(amountCents: number, quote: ClientQuote): boolean {
  return amountCents === quote.priceCents;
}

export function resolvePaymentAmountCents(quoteJson: string | null, requestedAmountCents?: number): number {
  if (quoteJson) {
    const quote = JSON.parse(quoteJson) as { priceCents?: number };
    if (!quote.priceCents || quote.priceCents < 50) {
      throw new Error('Quote price is missing');
    }
    return quote.priceCents;
  }
  if (!requestedAmountCents || requestedAmountCents < 50) {
    throw new Error('Invalid amount');
  }
  return requestedAmountCents;
}
