/**
 * Growth Lab Orchestrator
 *
 * Provides ICE scoring, intake questions, and LLM prompt templates
 * for the growth experiment workflow.
 */

// ─── ICE SCORING ──────────────────────────────────────────────────────────────

/**
 * Compute the ICE score from impact, confidence, and ease (each 1-10).
 * Formula: (impact * confidence * ease) / 100, rounded to 2 decimal places.
 */
export function computeIceScore(impact: number, confidence: number, ease: number): number {
  return Math.round((impact * confidence * ease) / 100 * 100) / 100;
}

// ─── INTAKE QUESTIONS ─────────────────────────────────────────────────────────

export function getGrowthLabIntakeQuestions(answeredIds: string[]) {
  const all = [
    {
      id: 'product_desc',
      question: 'Describe your product/service in 2-3 sentences.',
      type: 'freeform' as const,
      required: true,
    },
    {
      id: 'icp',
      question: 'Who is your ideal customer? (role, company size, pain level)',
      type: 'freeform' as const,
      required: true,
    },
    {
      id: 'funnel_top',
      question: 'How many monthly visitors/impressions does your top-of-funnel get?',
      type: 'freeform' as const,
      required: true,
    },
    {
      id: 'funnel_signup',
      question: 'What is your current signup/lead conversion rate?',
      type: 'freeform' as const,
      required: true,
    },
    {
      id: 'funnel_activation',
      question: 'What percentage of signups reach your "aha moment"?',
      type: 'freeform' as const,
      required: true,
    },
    {
      id: 'funnel_retention',
      question: 'What is your 30-day retention rate?',
      type: 'freeform' as const,
      required: false,
    },
    {
      id: 'channels',
      question: 'Which acquisition channels are you currently using? (paid ads, SEO, referral, etc.)',
      type: 'freeform' as const,
      required: true,
    },
    {
      id: 'budget',
      question: 'What is your monthly growth/marketing budget?',
      type: 'freeform' as const,
      required: false,
    },
  ];
  return all.filter(q => !answeredIds.includes(q.id));
}

// ─── LLM PROMPTS ──────────────────────────────────────────────────────────────

export const FUNNEL_DIAGNOSIS_PROMPT = (answers: Record<string, string>) =>
  `You are a senior growth strategist. Diagnose the biggest funnel drop-off for this product.

PRODUCT: ${(answers.product_desc || '').slice(0, 500)}
ICP: ${(answers.icp || '').slice(0, 300)}
TOP OF FUNNEL: ${(answers.funnel_top || 'unknown').slice(0, 200)}
SIGNUP RATE: ${(answers.funnel_signup || 'unknown').slice(0, 200)}
ACTIVATION RATE: ${(answers.funnel_activation || 'unknown').slice(0, 200)}
RETENTION (30d): ${(answers.funnel_retention || 'unknown').slice(0, 200)}
CHANNELS: ${(answers.channels || 'unknown').slice(0, 300)}
BUDGET: ${(answers.budget || 'unknown').slice(0, 100)}

Identify:
1. The biggest drop-off stage (awareness -> signup -> activation -> retention -> revenue)
2. Root cause hypothesis (1-2 sentences)
3. The ONE metric to move first

Respond with JSON:
{
  "biggestDropOff": "signup|activation|retention|awareness|revenue",
  "rootCause": "...",
  "primaryMetric": "...",
  "funnelAnalysis": {
    "awareness": { "value": "...", "health": "good|warning|critical" },
    "signup": { "value": "...", "health": "good|warning|critical" },
    "activation": { "value": "...", "health": "good|warning|critical" },
    "retention": { "value": "...", "health": "good|warning|critical" }
  }
}`;

export const EXPERIMENT_GENERATOR_PROMPT = (diagnosis: string, answers: Record<string, string>) =>
  `You are a growth experiment designer. Generate 10 experiments to address the diagnosed funnel issue.

DIAGNOSIS:
${diagnosis}

PRODUCT: ${(answers.product_desc || '').slice(0, 500)}
ICP: ${(answers.icp || '').slice(0, 300)}
CHANNELS: ${(answers.channels || '').slice(0, 300)}
BUDGET: ${(answers.budget || 'unknown').slice(0, 100)}

For each experiment, provide:
- title: short name (e.g. "Exit-intent email capture")
- hypothesis: "If we [action], then [metric] will [change] because [reason]"
- metric: the KPI to measure
- target_value: realistic target (e.g. "15%")
- baseline_value: current estimate (e.g. "8%")
- impact: 1-10 score (how much will this move the needle)
- confidence: 1-10 score (how sure are we this works)
- ease: 1-10 score (how easy to implement)

Respond with JSON:
{
  "experiments": [
    {
      "title": "...",
      "hypothesis": "...",
      "metric": "...",
      "target_value": "...",
      "baseline_value": "...",
      "impact": 8,
      "confidence": 7,
      "ease": 9
    }
  ]
}`;

export const AD_CREATIVE_PROMPT = (experiment: { title: string; hypothesis: string; metric: string }, icp: string) =>
  `You are a performance marketing creative director. Generate ad creative for this growth experiment.

EXPERIMENT: ${experiment.title}
HYPOTHESIS: ${experiment.hypothesis}
TARGET METRIC: ${experiment.metric}
ICP: ${icp.slice(0, 300)}

Generate 3 ad variations with:
1. Hook (first line, max 10 words — must stop the scroll)
2. Body (2-3 sentences explaining value prop)
3. CTA (call to action button text)
4. Platform recommendation (Meta, Google, LinkedIn, Twitter)

Respond with JSON:
{
  "adVariations": [
    {
      "hook": "...",
      "body": "...",
      "cta": "...",
      "platform": "...",
      "angle": "pain|gain|social_proof"
    }
  ]
}`;
