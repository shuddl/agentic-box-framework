/**
 * Operate Orchestrator
 *
 * Provides intake questions and LLM prompt templates for the
 * operational runbook, deployment checklist, incident playbooks,
 * and SLO definition workflow.
 */

// ─── INTAKE QUESTIONS ─────────────────────────────────────────────────────────

export function getOperateIntakeQuestions(answeredIds: string[]) {
  const all = [
    { id: 'app_description', question: 'What app are you operating? (URL or description)', type: 'freeform' as const, required: true },
    { id: 'tech_stack', question: 'What is the tech stack? (framework, database, hosting)', type: 'freeform' as const, required: true },
    { id: 'environments', question: 'What environments do you have?', type: 'single_choice' as const, required: true, options: [
      { id: 'prod_only', label: 'Production only', description: 'Single environment' },
      { id: 'staging_prod', label: 'Staging + Production', description: 'Two environments' },
      { id: 'dev_staging_prod', label: 'Dev + Staging + Prod', description: 'Full pipeline' },
    ]},
    { id: 'team_size', question: 'How many people handle ops? (solo founder, small team, etc.)', type: 'freeform' as const, required: true },
    { id: 'existing_monitoring', question: 'What monitoring do you have today? (none, basic logs, full observability)', type: 'freeform' as const, required: false },
  ];
  return all.filter(q => !answeredIds.includes(q.id));
}

// ─── LLM PROMPTS ──────────────────────────────────────────────────────────────

export const RUNBOOK_PROMPT = (answers: Record<string, string>) =>
  `You are a senior DevOps engineer. Generate a complete operational runbook.

APP: ${answers.app_description ?? 'unknown'}
TECH STACK: ${answers.tech_stack ?? 'unknown'}
ENVIRONMENTS: ${answers.environments ?? 'production only'}
TEAM: ${answers.team_size ?? 'solo'}

Write a complete Markdown runbook with these sections:
# Environment Overview
(services, dependencies, env vars, secrets)

# Deploy Steps
(numbered, each with verification step)

# Rollback Procedure
(step-by-step with decision tree for rollback triggers)

# Service Dependencies
(map of what depends on what)

Rules:
- Every step must be copy-pasteable
- Every step must have a verification/smoke test
- Rollback must work if deploy fails at any step
- Include specific commands for the stated tech stack`;

export const DEPLOYMENT_CHECKLIST_PROMPT = (answers: Record<string, string>) =>
  `Generate a deployment checklist as JSON array.

APP: ${answers.app_description ?? 'unknown'}
TECH STACK: ${answers.tech_stack ?? 'unknown'}

Each item: {"phase": "pre_deploy|deploy|post_deploy", "description": "...", "command": "...", "verifyCommand": "..."}

Include at minimum:
Pre-deploy: env vars, pending migrations, secrets rotation check
Deploy: build command, health check URL, smoke test
Post-deploy: verify metrics, confirm alerts, update status page

Respond with JSON array only.`;

export const INCIDENT_PLAYBOOK_PROMPT = (answers: Record<string, string>) =>
  `Generate 5 incident playbooks as JSON for this app.

APP: ${answers.app_description ?? 'unknown'}
TECH STACK: ${answers.tech_stack ?? 'unknown'}

5 scenarios:
1. Database unavailable
2. API timeout / slow responses
3. Authentication failure
4. Storage full
5. Build/deploy failure

Each playbook: {"scenario": "...", "detect": "...", "diagnose": "...", "mitigate": "...", "escalate": "...", "postIncident": "..."}

Respond with JSON array only.`;

export const SLO_PROMPT = (answers: Record<string, string>) =>
  `Define SLOs and alert routes for this app.

APP: ${answers.app_description ?? 'unknown'}
TECH STACK: ${answers.tech_stack ?? 'unknown'}
TEAM: ${answers.team_size ?? 'solo'}

Generate JSON:
{
  "slos": [
    {"metric": "availability", "target": 99.5, "unit": "%", "window": "monthly"},
    {"metric": "p95_latency", "target": 500, "unit": "ms", "window": "hourly"},
    {"metric": "error_rate", "target": 0.1, "unit": "%", "window": "hourly"}
  ],
  "alertRoutes": [
    {"channel": "email", "configured": true, "target": "owner email"},
    {"channel": "slack", "configured": false, "target": ""},
    {"channel": "pagerduty", "configured": false, "target": ""}
  ]
}`;
