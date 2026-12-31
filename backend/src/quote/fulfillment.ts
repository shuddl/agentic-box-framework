import type { RequestType } from './quote-contract';

export interface FulfillmentPlan {
  requestType: RequestType;
  filename: string;
  mimeType: string;
  instruction: string;
}

const PLANS: Record<RequestType, Omit<FulfillmentPlan, 'requestType'>> = {
  writing: { filename: 'deliverable.md', mimeType: 'text/markdown', instruction: 'Write the finished document.' },
  translation: { filename: 'translation.md', mimeType: 'text/markdown', instruction: 'Translate the source into the requested language and return only the translation.' },
  marketing: { filename: 'marketing-pack.md', mimeType: 'text/markdown', instruction: 'Write the campaign copy, SEO brief, ads, or email sequence named in the request.' },
  data: { filename: 'analysis.csv', mimeType: 'text/csv', instruction: 'Return a CSV with headers, then a short analysis after a blank line.' },
  software: { filename: 'software-result.md', mimeType: 'text/markdown', instruction: 'Describe the working software result and the URL.' },
  ai: { filename: 'ai-system.md', mimeType: 'text/markdown', instruction: 'Return the runnable prompt system or automation instructions.' },
  design: { filename: 'design.svg', mimeType: 'image/svg+xml', instruction: 'Return one complete SVG file and nothing else.' },
  media: { filename: 'media-deliverable.svg', mimeType: 'image/svg+xml', instruction: 'Return one complete SVG storyboard or edited still and nothing else.' },
  admin: { filename: 'admin-result.csv', mimeType: 'text/csv', instruction: 'Return the completed sheet, SOP, draft, or schedule. Use CSV when the result is tabular.' },
  support: { filename: 'support-log.md', mimeType: 'text/markdown', instruction: 'Write the support replies and the handoff log.' },
  finance: { filename: 'workpaper.csv', mimeType: 'text/csv', instruction: 'Return the workpaper, model, or bookkeeping file as CSV with headers.' },
  it: { filename: 'it-runbook.md', mimeType: 'text/markdown', instruction: 'Return the config, script, or runbook the client can apply.' },
  engineering: { filename: 'specification.md', mimeType: 'text/markdown', instruction: 'Return the drawing notes, calculation, or specification.' },
  legal: { filename: 'legal-draft.md', mimeType: 'text/markdown', instruction: 'Return the draft document. Do not claim to be the client attorney.' },
};

export function fulfillmentPlan(requestType: RequestType): FulfillmentPlan {
  return { requestType, ...PLANS[requestType] };
}

export function buildFulfillmentPrompt(input: {
  requestType: RequestType;
  restatedRequest: string;
  deliverable: string;
  acceptanceChecks: string[];
  sourceMaterial: string;
}): string {
  const plan = fulfillmentPlan(input.requestType);
  return [
    plan.instruction,
    `Request: ${input.restatedRequest}`,
    `Deliverable: ${input.deliverable}`,
    `Acceptance checks:\n${input.acceptanceChecks.map((check) => `- ${check}`).join('\n')}`,
    `Source material:\n${input.sourceMaterial || '(none)'}`,
    'The deliverable must contain the acceptance-check wording so each check can be verified.',
    'Return only the deliverable content.',
  ].join('\n\n');
}

export function normalizeDeliverable(requestType: RequestType, raw: string): string {
  const text = raw.trim();
  if (!text) throw new Error('Fulfillment returned an empty deliverable.');
  if ((requestType === 'design' || requestType === 'media') && !text.includes('<svg')) {
    throw new Error('Design and media fulfillment must return an SVG deliverable.');
  }
  return text;
}
