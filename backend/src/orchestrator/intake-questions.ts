/**
 * Static intake question data and prompt builder for the intake engine.
 * Extracted from TaskOrchestrator to reduce file size.
 */

export interface IntakeOption {
  id: string;
  label: string;
  description: string;
}

export interface IntakeSubfield {
  id: string;
  label: string;
  type: 'file' | 'color' | 'text';
  default?: string;
}

export interface IntakeQuestion {
  id: string;
  resolves: string;
  question: string;
  type?: 'freeform' | 'single_choice' | 'philosophy' | 'brand_upload';
  required?: boolean;
  isPhilosophyQuestion?: boolean;
  options: IntakeOption[];
  subfields?: IntakeSubfield[];
}

export interface IntakeAnswer {
  questionId: string;
  selectedOption: string;
  freeformNote?: string;
}

/**
 * Static presentation intake questions. Returns only questions
 * whose IDs are not in the answeredIds set.
 */
export function getPresentationIntakeQuestions(answeredIds: string[]): IntakeQuestion[] {
  const allQuestions: IntakeQuestion[] = [
    { id: 'company_name', resolves: 'company identity', question: 'What is your organization/project name and a one-line description?', type: 'freeform', required: true, options: [] },
    { id: 'problem', resolves: 'problem definition', question: 'What specific problem does this presentation address, and who is the audience?', type: 'freeform', required: true, options: [] },
    { id: 'solution', resolves: 'solution clarity', question: 'What is the key message or solution being presented?', type: 'freeform', required: true, options: [] },
    { id: 'market', resolves: 'market context', question: 'What is the context or background for this presentation?', type: 'freeform', required: true, options: [] },
    { id: 'traction', resolves: 'supporting data', question: 'What data, evidence, or traction supports your message?', type: 'freeform', required: true, options: [] },
    { id: 'team', resolves: 'presenter credibility', question: 'Who is presenting this and why are they credible?', type: 'freeform', required: true, options: [] },
    { id: 'ask', resolves: 'presentation goals', question: 'What is the primary goal or call to action for this presentation?', type: 'freeform', required: true, options: [] },
    { id: 'audience_type', resolves: 'audience targeting', question: 'Who is the primary audience for this presentation?', type: 'single_choice', required: true, options: [
      { id: 'internal', label: 'Internal Team', description: 'Employees, stakeholders within the company' },
      { id: 'external', label: 'External General', description: 'Customers, partners, or a general audience' },
      { id: 'investor', label: 'Investors', description: 'VCs, angel investors, for fundraising' },
    ]},
    { id: 'brand_kit', resolves: 'brand identity assets', question: 'Do you have brand assets? Upload your logo and set your brand colors.', type: 'brand_upload', required: false, options: [], subfields: [
      { id: 'logo', label: 'Logo (PNG/SVG)', type: 'file' },
      { id: 'primary_color', label: 'Primary color', type: 'color', default: '#1e293b' },
      { id: 'accent_color', label: 'Accent color', type: 'color', default: '#3b82f6' },
      { id: 'font_family', label: 'Font', type: 'text', default: 'Inter' },
    ]},
    { id: 'design_philosophy', resolves: 'visual design direction', question: 'Choose the visual aesthetic for your presentation', type: 'philosophy', required: true, isPhilosophyQuestion: true, options: [
      { id: 'void_glass', label: 'Void Glass', description: 'Dark, precise, glass surfaces — like Linear or Vercel' },
      { id: 'editorial_precision', label: 'Editorial', description: 'Clean, white, typographic — like Stripe or Apple' },
      { id: 'raw_signal', label: 'Raw Signal', description: 'Bold, black borders, hard shadows — brutalist & confident' },
      { id: 'terra_warmth', label: 'Terra Warmth', description: 'Warm, organic, serif — like Aesop or DTC brands' },
      { id: 'neon_flux', label: 'Neon Flux', description: 'Dark, neon glows, gradient mesh — cutting-edge AI/tech' },
    ]},
  ];
  return allQuestions.filter(q => !answeredIds.includes(q.id));
}

/** The default design philosophy options used as a fallback in generateIntakeQuestions. */
export const DESIGN_PHILOSOPHY_FALLBACK_QUESTION: IntakeQuestion = {
  id: 'design_philosophy',
  resolves: 'visual design direction',
  question: 'What visual direction do you want?',
  isPhilosophyQuestion: true,
  options: [
    { id: 'void_glass', label: 'Void Glass', description: 'Dark, precise, glass surfaces — like Linear or Vercel' },
    { id: 'editorial_precision', label: 'Editorial', description: 'Clean, white, typographic — like Stripe or Apple' },
    { id: 'raw_signal', label: 'Raw Signal', description: 'Bold, black borders, hard shadows — brutalist & confident' },
    { id: 'terra_warmth', label: 'Terra Warmth', description: 'Warm, organic, serif — like Aesop or DTC brands' },
    { id: 'neon_flux', label: 'Neon Flux', description: 'Dark, neon glows, gradient mesh — cutting-edge AI/tech' },
  ],
};

/**
 * Builds the Claude prompt for generating intake questions.
 */
export function buildIntakeQuestionsPrompt(
  instruction: string,
  classification: { appType: string; complexity: string; ambiguityScore: number; missingRequirements: string[] },
  previousAnswers: IntakeAnswer[],
): string {
  const answeredIds = previousAnswers.map((a) => a.questionId);
  const answeredContext =
    previousAnswers.length > 0
      ? `\nPREVIOUS ANSWERS:\n${previousAnswers
          .map(
            (a) =>
              `- ${a.questionId}: ${a.selectedOption}${a.freeformNote ? ` (note: ${a.freeformNote})` : ''}`
          )
          .join('\n')}`
      : '';

  return `Generate targeted intake questions for this app build request.

REQUEST: "${instruction}"
APP TYPE: ${classification.appType}
COMPLEXITY: ${classification.complexity}
AMBIGUITY SCORE: ${classification.ambiguityScore}
MISSING: ${classification.missingRequirements.join(', ') || 'none'}
ALREADY ANSWERED IDs: ${answeredIds.join(', ') || 'none'}${answeredContext}

Generate 2-4 questions (NOT already answered) that resolve key ambiguities.
ALWAYS include one question with id="design_philosophy" for visual style.

Respond ONLY with a JSON array (no markdown):
[
  {
    "id": "unique_snake_case_id",
    "resolves": "what ambiguity this resolves",
    "question": "The question text?",
    "isPhilosophyQuestion": false,
    "options": [
      { "id": "a", "label": "Short label", "description": "One sentence description" }
    ]
  }
]

RULES:
- design_philosophy question MUST have id="design_philosophy", isPhilosophyQuestion=true
- design_philosophy options MUST use exactly these ids: void_glass, editorial_precision, raw_signal, terra_warmth, neon_flux
- Max 3 options per question (4 if genuinely needed)
- Do NOT ask questions already answered`;
}

/**
 * Parses the raw Claude response for intake questions and ensures
 * the design philosophy fallback question is included when needed.
 */
export function parseIntakeQuestionsResponse(
  text: string,
  answeredIds: string[],
): IntakeQuestion[] {
  let raw: unknown;
  try {
    const trimmed = text.trim();
    const start = trimmed.indexOf('[');
    const end = trimmed.lastIndexOf(']');
    raw = start >= 0 && end > start ? JSON.parse(trimmed.slice(start, end + 1)) : [];
  } catch {
    raw = [];
  }

  if (!Array.isArray(raw)) return [];

  const hasPhilosophy = (raw as IntakeQuestion[]).some((q) => q.id === 'design_philosophy');
  if (!hasPhilosophy && !answeredIds.includes('design_philosophy')) {
    (raw as IntakeQuestion[]).push({ ...DESIGN_PHILOSOPHY_FALLBACK_QUESTION });
  }

  return (raw as IntakeQuestion[]).filter((q) => !answeredIds.includes(q.id));
}
