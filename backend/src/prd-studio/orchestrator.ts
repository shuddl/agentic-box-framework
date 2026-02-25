export const PRD_OUTLINE_PROMPT = (productDesc: string, users: string, problem: string, constraints: string) =>
  `You are a senior product manager. Create a PRD outline for this product.

PRODUCT: ${productDesc.slice(0, 500)}
TARGET USERS: ${users.slice(0, 300)}
PROBLEM: ${problem.slice(0, 500)}
CONSTRAINTS: ${constraints.slice(0, 300)}

Generate a JSON outline with these exact sections:
{
  "sections": [
    "Problem Statement", "Goals", "Non-Goals", "User Stories",
    "API Surface", "Data Schema", "Success Metrics",
    "Competitive Landscape", "Scope/Risks", "Cost Estimate", "Milestone Plan"
  ],
  "keyDecisions": ["decision 1 that needs to be made", ...],
  "suggestedTechStack": ["tech 1", ...]
}

Respond with JSON only.`;

export const PRD_DRAFT_PROMPT = (outline: string, answers: Record<string, string>) =>
  `You are a senior product manager writing a full PRD. Use the approved outline and founder answers.

OUTLINE:
${outline}

FOUNDER ANSWERS:
${Object.entries(answers).map(([k, v]) => `${k}: ${String(v).slice(0, 300)}`).join('\n')}

Write the complete PRD in Markdown. Include ALL 11 sections:
1. Problem Statement (one paragraph, no fluff)
2. Goals (numbered, each testable)
3. Non-Goals (what we are explicitly NOT building)
4. User Stories (format: "As a [user], I want [action] so that [outcome]" + acceptance criteria)
5. API Surface (table: method, path, auth, purpose)
6. Data Schema (SQL DDL snippets)
7. Success Metrics (quantified KPIs with baseline + target)
8. Competitive Landscape (3-5 competitors, gap matrix table)
9. Scope/Risks (likelihood x impact matrix)
10. Cost Estimate (token-based + API + infra breakdown)
11. Milestone Plan (phase > deliverable > acceptance criteria > estimate)

Rules:
- No vague language ("fast", "scalable", "good UX")
- Every metric has a number
- Every user story has acceptance criteria
- Every goal has a matching non-goal

Respond with the full Markdown PRD.`;

export const COMPETITIVE_ANALYSIS_PROMPT = (productDesc: string, market: string) =>
  `You are a competitive intelligence analyst. Find 3-5 direct competitors for this product.

PRODUCT: ${productDesc.slice(0, 500)}
TARGET MARKET: ${market.slice(0, 300)}

For each competitor provide:
1. Name and URL
2. Pricing (free/paid tiers)
3. Key features (3-5 bullet points)
4. What they lack (gaps this product can exploit)

Then generate a Competitive Gap Matrix as a Markdown table.

Respond with JSON:
{
  "competitors": [{"name": "...", "url": "...", "pricing": "...", "features": [...], "gaps": [...]}],
  "gapMatrixMarkdown": "| Feature | ... |\\n| --- | ... |\\n..."
}`;

export function getPrdIntakeQuestions(answeredIds: string[]) {
  const all = [
    { id: 'product_desc', question: 'Describe the product you want to build in 2-3 sentences.', type: 'freeform' as const, required: true },
    { id: 'target_users', question: 'Who are the primary users? Be specific about their role and pain.', type: 'freeform' as const, required: true },
    { id: 'problem', question: 'What specific problem does this solve? How do users handle it today?', type: 'freeform' as const, required: true },
    { id: 'constraints', question: 'Any constraints? (budget, timeline, tech stack, compliance)', type: 'freeform' as const, required: false },
    { id: 'tech_stack', question: 'Preferred tech stack?', type: 'single_choice' as const, required: true, options: [
      { id: 'nextjs', label: 'Next.js + TypeScript', description: 'React framework, Vercel/Cloudflare deployment' },
      { id: 'python', label: 'Python + FastAPI', description: 'API-first, data-heavy applications' },
      { id: 'flexible', label: 'Let AI decide', description: 'Best stack for the requirements' },
    ]},
    { id: 'existing_systems', question: 'Any existing systems this must integrate with?', type: 'freeform' as const, required: false },
  ];
  return all.filter(q => !answeredIds.includes(q.id));
}
