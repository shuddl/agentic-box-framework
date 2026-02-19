'use client';

import { useEffect, useRef, useState } from 'react';
import { useStore } from '@/store';
import { createGoal } from '@/lib/api';
import type { GoalPriority, GoalType } from '@/types';

const GOAL_TYPES: { value: GoalType; label: string }[] = [
  { value: 'build', label: 'Build' },
  { value: 'grow', label: 'Grow' },
  { value: 'operate', label: 'Operate' },
  { value: 'custom', label: 'Custom' },
];

const PRIORITIES: GoalPriority[] = ['critical', 'high', 'medium', 'low'];

const DELIVERABLES = ['Web app preview', 'Research report', 'Automation flow', 'Content pack', 'Client handoff'];
const PROVIDERS = ['anthropic', 'openai', 'github', 'stripe', 'resend'] as const;
const QUICK_PROMPTS = [
  'Launch a conversion-focused homepage with instant chat onboarding.',
  'Map an AI workflow dashboard before starting full implementation.',
  'Show a no-code style demo path for agent orchestration.',
] as const;

type Provider = (typeof PROVIDERS)[number];
type ChatRole = 'agent' | 'founder';

type ChatMessage = {
  role: ChatRole;
  text: string;
  detail?: string;
};

type PreviewPlan = {
  title: string;
  summary: string;
  phases: string[];
  deliverables: string[];
  guardrails: string[];
  timeline: Array<{
    id: string;
    label: string;
    start: number;
    span: number;
    duration: string;
    owner: string;
    gate: string;
  }>;
  productionPlan: Array<{
    track: string;
    owner: string;
    objective: string;
    acceptance: string;
  }>;
  tokenSafety: string;
};

const INITIAL_CHAT: ChatMessage[] = [
  {
    role: 'agent',
    text: 'Describe what you want to launch. I will map scope, UX flow, and demo stages before development starts.',
    detail: 'No build tokens are spent until you click Begin Development.',
  },
];

function buildPreviewPlan(
  goalText: string,
  type: GoalType,
  deliverableType: string,
  checkpointMode: 'phase' | 'milestone'
): PreviewPlan {
  const compactGoal = goalText.replace(/\s+/g, ' ').trim();
  const title = compactGoal.slice(0, 72);

  const phaseMap: Record<GoalType, string[]> = {
    build: ['Intent capture chat', 'Experience blueprint', 'Visual proof-of-capability', 'Development handoff'],
    grow: ['Signal capture', 'Growth loop blueprint', 'Experiment routing', 'Execution handoff'],
    operate: ['Ops intake', 'Reliability planning', 'Automation safeguards', 'Execution handoff'],
    custom: ['Intent capture', 'Scope synthesis', 'Capability storyboard', 'Execution handoff'],
  };

  const phases = phaseMap[type];
  const summary =
    checkpointMode === 'phase'
      ? 'Phase checkpoints will pause for founder confirmation before any irreversible execution.'
      : 'Milestone checkpoints will gate execution at key release moments while preserving momentum.';

  const deliverables = [
    `Interactive capability walkthrough for: ${title || 'your launch goal'}`,
    `${deliverableType} outline with UX states and CTA flow`,
    'Execution-ready plan with approvals, dependencies, and success criteria',
  ];

  const guardrails = [
    'Keep chat-first onboarding live immediately on page load.',
    'Show realistic product outcomes before starting development.',
    'Require explicit founder approval before token-consuming execution.',
  ];

  const ownerMap: Record<GoalType, string[]> = {
    build: ['Product Design', 'Frontend Systems', 'Agent Runtime', 'Launch Ops'],
    grow: ['Growth Strategy', 'Experiment Ops', 'Agent Runtime', 'Launch Ops'],
    operate: ['Operations', 'Reliability', 'Agent Runtime', 'Launch Ops'],
    custom: ['Strategy', 'Execution', 'Agent Runtime', 'Launch Ops'],
  };
  const durations = ['0-1d', '1-3d', '3-5d', '5-7d'];

  const timeline = phases.map((phase, index) => {
    const start = Math.round((index / phases.length) * 100);
    const span = Math.max(18, Math.round(100 / phases.length) - 4);
    return {
      id: `timeline_${index + 1}`,
      label: phase,
      start,
      span: Math.min(span, 100 - start),
      duration: durations[index] || `${index + 1}d`,
      owner: ownerMap[type][index] || 'Execution',
      gate: checkpointMode === 'phase' ? 'Founder checkpoint' : 'Milestone checkpoint',
    };
  });

  const productionPlan = [
    {
      track: 'Experience',
      owner: ownerMap[type][0] || 'Product',
      objective: `Ship a clear user-facing surface for "${title || 'the launch goal'}" with measurable onboarding flow.`,
      acceptance: 'Blueprint, CTA flow, and empty/error/loading states defined.',
    },
    {
      track: 'Runtime',
      owner: 'Agent Runtime',
      objective: 'Compile capability graph, enforce runtime policy, and set quality gates before heavy execution.',
      acceptance: 'Policy, evaluator, and retry envelopes confirmed before build kickoff.',
    },
    {
      track: 'Delivery',
      owner: ownerMap[type][2] || 'Execution',
      objective: `Produce ${deliverableType.toLowerCase()} plus handoff-ready artifacts with provenance.`,
      acceptance: 'Primary artifact passes quality gate and appears in deliverables history.',
    },
    {
      track: 'Launch Ops',
      owner: 'Launch Ops',
      objective: 'Prepare rollback, smoke checks, and incident path before release exposure.',
      acceptance: 'Operational checklist complete with explicit go/no-go criteria.',
    },
  ];

  return {
    title: title || 'Launch a high-conversion product surface',
    summary,
    phases,
    deliverables,
    guardrails,
    timeline,
    productionPlan,
    tokenSafety: 'Estimated token burn before Begin Development: 0',
  };
}

function assistantFollowUp(plan: PreviewPlan): ChatMessage {
  return {
    role: 'agent',
    text: `Blueprint ready. I mapped ${plan.phases.length} phases plus a visual timeline and production plan before build.`,
    detail: 'Refine the scope in chat or click Begin Development when ready.',
  };
}

export function GoalInput({ onGoalCreated }: { onGoalCreated?: (goalId: string) => void }) {
  const [input, setInput] = useState('');
  const [type, setType] = useState<GoalType>('build');
  const [priority, setPriority] = useState<GoalPriority>('high');
  const [deliverableType, setDeliverableType] = useState('Web app preview');
  const [deadline, setDeadline] = useState('');
  const [checkpointMode, setCheckpointMode] = useState<'phase' | 'milestone'>('phase');
  const [providerKeysRequired, setProviderKeysRequired] = useState<Provider[]>(['anthropic']);
  const [objectiveMetric, setObjectiveMetric] = useState('');
  const [objectiveTarget, setObjectiveTarget] = useState('');
  const [objectiveUnit, setObjectiveUnit] = useState('');
  const [objectiveSuccessCriteria, setObjectiveSuccessCriteria] = useState('');
  const [objectiveDeadlineDays, setObjectiveDeadlineDays] = useState('45');
  const [agentSquadEnabled, setAgentSquadEnabled] = useState(true);
  const [desiredAgents, setDesiredAgents] = useState(4);
  const [autonomousEnabled, setAutonomousEnabled] = useState(true);
  const [maxCycles, setMaxCycles] = useState(4);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [showAdvancedControls, setShowAdvancedControls] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(INITIAL_CHAT);
  const [previewPlan, setPreviewPlan] = useState<PreviewPlan | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const addGoal = useStore((s) => s.addGoal);
  const addActivity = useStore((s) => s.addActivity);

  useEffect(
    () => () => {
      if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    },
    []
  );

  const previewGoalFlow = (prompt: string) => {
    const trimmed = prompt.trim();
    if (!trimmed || isPreviewing) return;

    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);

    setInput(trimmed);
    setIsPreviewing(true);
    setChatMessages((prev) => [...prev, { role: 'founder', text: trimmed }]);

    const nextPlan = buildPreviewPlan(trimmed, type, deliverableType, checkpointMode);
    previewTimerRef.current = setTimeout(() => {
      setPreviewPlan(nextPlan);
      setChatMessages((prev) => [...prev, assistantFollowUp(nextPlan)]);
      setIsPreviewing(false);
      previewTimerRef.current = null;
    }, 320);
  };

  const handleSubmit = async () => {
    const trimmed = input.trim();
    if (!trimmed || isSubmitting) return;
    if (!previewPlan) {
      previewGoalFlow(trimmed);
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await createGoal(trimmed, trimmed.slice(0, 80), type, checkpointMode, {
        providerKeysRequired,
        deployTarget: 'cloudflare_managed',
        objective:
          objectiveMetric.trim() && objectiveTarget.trim()
            ? {
                metric: objectiveMetric.trim(),
                targetValue: Number(objectiveTarget),
                unit: objectiveUnit.trim() || undefined,
                deadlineDays: objectiveDeadlineDays ? Number(objectiveDeadlineDays) : undefined,
                successCriteria: objectiveSuccessCriteria.trim() || undefined,
              }
            : undefined,
        agentSquad: {
          enabled: agentSquadEnabled,
          desiredAgents,
        },
        autonomousIteration: {
          enabled: autonomousEnabled,
          maxCycles,
        },
      });

      const goal = {
        id: response.id,
        title: trimmed.slice(0, 80),
        description: trimmed,
        type,
        status: 'queued' as const,
        progress: 0,
        currentStep: 'Queued - waiting to start',
        deliverableType,
        priority,
        deadline: deadline || undefined,
        checkpointState: 'idle' as const,
        pendingCommentCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      addGoal(goal);
      addActivity({
        id: `act_${Date.now()}`,
        goalId: response.id,
        goalTitle: goal.title,
        type: 'info',
        milestoneType: 'define',
        message: `Defined: ${goal.title}`,
        detail: `${goal.type.toUpperCase()} | ${goal.deliverableType} | ${goal.priority.toUpperCase()}`,
        timestamp: new Date().toISOString(),
      });

      onGoalCreated?.(response.id);
      setInput('');
      setPreviewPlan(null);
      setChatMessages(INITIAL_CHAT);
    } catch (err) {
      addActivity({
        id: `act_${Date.now()}_err`,
        type: 'error',
        milestoneType: 'system',
        message: `Failed to create goal: ${err instanceof Error ? err.message : 'Unknown error'}`,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="panel-strong surface-glow p-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-sm display-face text-[var(--foreground)]">Instant Founder Chat</h3>
          <p className="mono-face text-[10px] text-[var(--muted-foreground)] uppercase tracking-[0.08em]">
            Preview first, launch when ready
          </p>
        </div>
        <span className="text-[10px] rounded-full border border-[var(--ok)]/40 bg-[rgba(145,201,172,0.12)] px-2 py-1 text-[var(--ok)]">
          0 token burn before launch
        </span>
      </div>

      <div className="rounded-xl border border-[var(--border)] bg-[linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.02))] p-2 max-h-[196px] overflow-y-auto space-y-2">
        {chatMessages.slice(-6).map((message, index) => (
          <div
            key={`${message.role}_${index}`}
            className={`rounded-lg border px-2.5 py-2 ${
              message.role === 'agent'
                ? 'border-[var(--border)] bg-[var(--surface)]'
                : 'border-[var(--accent)]/45 bg-[rgba(217,209,190,0.08)]'
            }`}
          >
            <p className="mono-face text-[9px] uppercase tracking-[0.08em] text-[var(--muted-foreground)]">
              {message.role === 'agent' ? 'AgentBox' : 'Founder'}
            </p>
            <p className="text-xs text-[var(--foreground)]">{message.text}</p>
            {message.detail ? <p className="text-[10px] text-[var(--muted-foreground)] mt-1">{message.detail}</p> : null}
          </div>
        ))}
        {isPreviewing ? (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 animate-pulse">
            <p className="mono-face text-[9px] uppercase tracking-[0.08em] text-[var(--muted-foreground)]">AgentBox</p>
            <p className="text-xs text-[var(--foreground)]">Synthesizing a no-token launch blueprint...</p>
          </div>
        ) : null}
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            onClick={() => previewGoalFlow(prompt)}
            className="text-[10px] px-2 py-1 rounded-full border border-[var(--border)] text-[var(--foreground-soft)] hover:text-[var(--foreground)] transition-colors"
          >
            {prompt}
          </button>
        ))}
      </div>

      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            void handleSubmit();
            return;
          }
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            previewGoalFlow(input);
          }
        }}
        placeholder="Describe the outcome you need. Press Enter to preview, then Begin Development when it looks right."
        className="w-full mt-3 bg-transparent text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] resize-none outline-none text-sm min-h-[92px]"
        rows={4}
      />

      <div className="flex items-center justify-between mt-2">
        <span className="mono-face text-[10px] text-[var(--muted-foreground)]">Enter previews · Cmd/Ctrl+Enter launches</span>
        <button
          onClick={() => setShowAdvancedControls((value) => !value)}
          className="text-[10px] px-2.5 py-1 rounded-full border border-[var(--border)] text-[var(--foreground-soft)] hover:text-[var(--foreground)] transition-colors"
        >
          {showAdvancedControls ? 'Hide advanced controls' : 'Open advanced controls'}
        </button>
      </div>

      {previewPlan ? (
        <div className="mt-3 rounded-xl border border-[var(--accent)]/35 bg-[rgba(217,209,190,0.07)] p-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="display-face text-base text-[var(--foreground)]">{previewPlan.title}</h4>
            <span className="text-[10px] rounded-full border border-[var(--ok)]/40 px-2 py-0.5 text-[var(--ok)]">
              {previewPlan.tokenSafety}
            </span>
          </div>
          <p className="text-xs text-[var(--foreground-soft)] mt-1">{previewPlan.summary}</p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 mt-2">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <p className="mono-face text-[9px] uppercase tracking-[0.08em] text-[var(--muted-foreground)]">Phases</p>
              <ul className="space-y-1 mt-1">
                {previewPlan.phases.map((phase) => (
                  <li key={phase} className="text-[11px] text-[var(--foreground-soft)]">
                    {phase}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <p className="mono-face text-[9px] uppercase tracking-[0.08em] text-[var(--muted-foreground)]">Deliverables</p>
              <ul className="space-y-1 mt-1">
                {previewPlan.deliverables.map((item) => (
                  <li key={item} className="text-[11px] text-[var(--foreground-soft)]">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <p className="mono-face text-[9px] uppercase tracking-[0.08em] text-[var(--muted-foreground)]">Guardrails</p>
              <ul className="space-y-1 mt-1">
                {previewPlan.guardrails.map((item) => (
                  <li key={item} className="text-[11px] text-[var(--foreground-soft)]">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
            <p className="mono-face text-[9px] uppercase tracking-[0.08em] text-[var(--muted-foreground)]">Visual timeline</p>
            <div className="mt-1.5 space-y-1.5">
              {previewPlan.timeline.map((stage) => (
                <div key={stage.id} className="grid grid-cols-[110px_1fr] gap-2 items-center">
                  <div>
                    <p className="text-[10px] text-[var(--foreground)] leading-none">{stage.label}</p>
                    <p className="mono-face text-[9px] text-[var(--muted-foreground)] mt-0.5">{stage.duration}</p>
                  </div>
                  <div className="relative h-6 rounded-md border border-[var(--border)] bg-[var(--background-alt)] overflow-hidden">
                    <div
                      className="absolute top-0.5 bottom-0.5 rounded-sm bg-[linear-gradient(90deg,#91c9ac_0%,#d9d1be_100%)]"
                      style={{ left: `${stage.start}%`, width: `${stage.span}%` }}
                    />
                    <p className="absolute inset-0 px-2 flex items-center justify-between text-[9px]">
                      <span className="text-[var(--foreground-soft)] truncate">{stage.owner}</span>
                      <span className="mono-face text-[var(--muted-foreground)] truncate">{stage.gate}</span>
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
            <p className="mono-face text-[9px] uppercase tracking-[0.08em] text-[var(--muted-foreground)]">Production plan</p>
            <div className="mt-1.5 space-y-1.5">
              {previewPlan.productionPlan.map((item) => (
                <div key={item.track} className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] px-2 py-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] text-[var(--foreground)]">{item.track}</p>
                    <p className="mono-face text-[9px] uppercase text-[var(--muted-foreground)]">{item.owner}</p>
                  </div>
                  <p className="text-[10px] text-[var(--foreground-soft)] mt-0.5">{item.objective}</p>
                  <p className="text-[10px] text-[var(--muted-foreground)] mt-0.5">Exit: {item.acceptance}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {showAdvancedControls ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
            <div className="flex flex-wrap gap-1.5">
              {GOAL_TYPES.map((gt) => (
                <button
                  key={gt.value}
                  onClick={() => setType(gt.value)}
                  className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
                    type === gt.value
                      ? 'border-[var(--accent)] bg-[var(--surface-strong)] text-[var(--foreground)]'
                      : 'border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {gt.label}
                </button>
              ))}
            </div>

            <select
              value={deliverableType}
              onChange={(e) => setDeliverableType(e.target.value)}
              className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1.5 text-xs text-[var(--foreground)]"
            >
              {DELIVERABLES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>

            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as GoalPriority)}
              className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1.5 text-xs text-[var(--foreground)]"
            >
              {PRIORITIES.map((item) => (
                <option key={item} value={item}>
                  Priority: {item}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1.5 text-xs text-[var(--foreground)]"
            />
          </div>

          <div className="mt-3 panel p-2">
            <p className="mono-face text-[10px] text-[var(--muted-foreground)] mb-1">Execution controls</p>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {(['phase', 'milestone'] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => setCheckpointMode(mode)}
                  className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
                    checkpointMode === mode
                      ? 'border-[var(--accent)] bg-[var(--surface-strong)] text-[var(--foreground)]'
                      : 'border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  Checkpoint: {mode}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PROVIDERS.map((provider) => {
                const enabled = providerKeysRequired.includes(provider);
                return (
                  <button
                    key={provider}
                    onClick={() =>
                      setProviderKeysRequired((current) =>
                        current.includes(provider) ? current.filter((p) => p !== provider) : [...current, provider]
                      )
                    }
                    className={`px-2.5 py-1 text-[10px] uppercase rounded-full border transition-colors ${
                      enabled
                        ? 'border-[var(--accent)] text-[var(--foreground)]'
                        : 'border-[var(--border)] text-[var(--muted-foreground)]'
                    }`}
                  >
                    {enabled ? 'Key required:' : 'Optional:'} {provider}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-3 panel p-2">
            <p className="mono-face text-[10px] text-[var(--muted-foreground)] mb-1">Autonomous objective loop</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={objectiveMetric}
                onChange={(e) => setObjectiveMetric(e.target.value)}
                placeholder="Objective metric (e.g., newsletter_subscribers)"
                className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1.5 text-xs text-[var(--foreground)]"
              />
              <input
                value={objectiveTarget}
                onChange={(e) => setObjectiveTarget(e.target.value)}
                placeholder="Target value (e.g., 2000)"
                className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1.5 text-xs text-[var(--foreground)]"
                inputMode="numeric"
              />
              <input
                value={objectiveUnit}
                onChange={(e) => setObjectiveUnit(e.target.value)}
                placeholder="Unit (optional, e.g., subscribers)"
                className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1.5 text-xs text-[var(--foreground)]"
              />
              <input
                value={objectiveDeadlineDays}
                onChange={(e) => setObjectiveDeadlineDays(e.target.value)}
                placeholder="Deadline days (e.g., 45)"
                className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1.5 text-xs text-[var(--foreground)]"
                inputMode="numeric"
              />
              <input
                value={objectiveSuccessCriteria}
                onChange={(e) => setObjectiveSuccessCriteria(e.target.value)}
                placeholder="Success criteria (optional)"
                className="sm:col-span-2 bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1.5 text-xs text-[var(--foreground)]"
              />
            </div>

            <div className="flex flex-wrap gap-1.5 mt-2">
              <button
                onClick={() => setAgentSquadEnabled((v) => !v)}
                className={`px-2.5 py-1 text-[10px] uppercase rounded-full border transition-colors ${
                  agentSquadEnabled
                    ? 'border-[var(--accent)] text-[var(--foreground)]'
                    : 'border-[var(--border)] text-[var(--muted-foreground)]'
                }`}
              >
                Agent squad: {agentSquadEnabled ? 'enabled' : 'disabled'}
              </button>
              <button
                onClick={() => setAutonomousEnabled((v) => !v)}
                className={`px-2.5 py-1 text-[10px] uppercase rounded-full border transition-colors ${
                  autonomousEnabled
                    ? 'border-[var(--accent)] text-[var(--foreground)]'
                    : 'border-[var(--border)] text-[var(--muted-foreground)]'
                }`}
              >
                Autonomous iteration: {autonomousEnabled ? 'enabled' : 'disabled'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 mt-2">
              <label className="text-[10px] text-[var(--muted-foreground)] flex items-center gap-2">
                Agents
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={desiredAgents}
                  onChange={(e) => setDesiredAgents(Math.min(Math.max(Number(e.target.value) || 1, 1), 8))}
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1 text-xs text-[var(--foreground)]"
                />
              </label>
              <label className="text-[10px] text-[var(--muted-foreground)] flex items-center gap-2">
                Max cycles
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={maxCycles}
                  onChange={(e) => setMaxCycles(Math.min(Math.max(Number(e.target.value) || 1, 1), 12))}
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1 text-xs text-[var(--foreground)]"
                />
              </label>
            </div>
          </div>
        </>
      ) : null}

      <div className="flex items-center justify-between mt-3 pt-3 border-t border-[var(--border)]">
        <span className="mono-face text-[10px] text-[var(--muted-foreground)]">Preview first. Launch only when confident.</span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => previewGoalFlow(input)}
            disabled={!input.trim() || isPreviewing || isSubmitting}
            className="px-3 py-1.5 text-xs rounded-full border border-[var(--border)] text-[var(--foreground-soft)] hover:text-[var(--foreground)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {isPreviewing ? 'Mapping...' : 'Show Build Blueprint'}
          </button>
          <button
            onClick={() => void handleSubmit()}
            disabled={!input.trim() || isSubmitting || !previewPlan}
            className="px-4 py-1.5 text-xs font-medium rounded-full border border-[var(--accent)] text-[var(--foreground)] hover:bg-[var(--surface-strong)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {isSubmitting ? 'Launching...' : 'Begin Development'}
          </button>
        </div>
      </div>
    </div>
  );
}
