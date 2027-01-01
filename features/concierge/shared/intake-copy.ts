/**
 * Buyer-facing guided-entry copy and instruction composition.
 *
 * Assumptions:
 * - The four cards are examples. "Something else" accepts any other Upwork-style request.
 * - Category selection does not count as one of the 3 buyer turns. Turns are the guided questions.
 * - Recommended defaults fill unanswered questions from turn 2 onward so intake can finish without extra interrogation.
 */

export const ENTRY_CATEGORIES = [
  {
    id: 'website',
    label: 'Website/Funnel',
    summary: 'A site or funnel for your business',
  },
  {
    id: 'web_app',
    label: 'Web App/Portal',
    summary: 'A web app or portal people can sign in to',
  },
  {
    id: 'pitch_deck',
    label: 'Investor Pitch Deck',
    summary: 'A pitch deck for investors',
  },
  {
    id: 'storefront',
    label: 'Storefront/Tool',
    summary: 'A storefront or business tool',
  },
] as const;

export type EntryCategoryId = (typeof ENTRY_CATEGORIES)[number]['id'] | 'something_else';

export const GUIDED_QUESTIONS = [
  {
    id: 'businessName',
    question: 'What is your business name?',
    fieldLabel: 'Business name',
  },
  {
    id: 'finishedWork',
    question: 'What should the finished work look like?',
    fieldLabel: 'Finished work',
  },
  {
    id: 'inclusions',
    question: 'Anything that must be included or left out?',
    fieldLabel: 'Included or left out',
  },
] as const;

export const RECOMMENDED_ANSWERS = {
  finishedWork: 'Finished work that matches this request and is ready for customers to use',
  inclusions: 'Include the usual pieces for this kind of work. Leave out extras unless we agree on them.',
} as const;

export interface IntakeStartPayload {
  category: string;
  answers: string[];
  requestText: string;
}

export function requestTextForCategory(categoryId: string, somethingElseText = ''): string {
  if (categoryId === 'something_else') {
    return somethingElseText.trim();
  }
  const category = ENTRY_CATEGORIES.find((item) => item.id === categoryId);
  return category ? `${category.label}: ${category.summary}` : categoryId;
}

export function categoryLabel(categoryId: string): string {
  if (categoryId === 'something_else') return 'Something else';
  return ENTRY_CATEGORIES.find((item) => item.id === categoryId)?.label ?? categoryId;
}

export function goalTypeForCategory(categoryId: string): 'build' | 'pitch_deck' {
  return categoryId === 'pitch_deck' ? 'pitch_deck' : 'build';
}

export function recommendedAnswersFromTurn(existing: string[]): string[] {
  const next = GUIDED_QUESTIONS.map((_, index) => existing[index]?.trim() ?? '');
  if (!next[1]) next[1] = RECOMMENDED_ANSWERS.finishedWork;
  if (!next[2]) next[2] = RECOMMENDED_ANSWERS.inclusions;
  return next;
}

export function composeIntakeInstruction(payload: IntakeStartPayload): string {
  const [businessName = '', finishedWork = '', inclusions = ''] = payload.answers;
  const parts = [
    `Category: ${categoryLabel(payload.category)}.`,
    payload.requestText.trim(),
    businessName.trim() ? `Business name: ${businessName.trim()}.` : '',
    finishedWork.trim() ? `Finished work: ${finishedWork.trim()}.` : '',
    inclusions.trim() ? `Include or leave out: ${inclusions.trim()}.` : '',
  ].filter(Boolean);
  const instruction = parts.join(' ').replace(/\s+/g, ' ').trim();
  return instruction.length >= 10 ? instruction : `${instruction} Start this request.`.trim();
}
