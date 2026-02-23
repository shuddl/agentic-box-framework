'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useStore } from '@/store';
import {
  API_BASE,
  USER_ID,
  isApiError,
  acceptTaskCollaboratorInvite,
  addTaskCollaborator,
  createTaskCollaboratorInvite,
  createTaskMessage,
  createGoalComment,
  decomposeTaskGraph,
  compileCapabilityGraph,
  getAnalyticsErrors,
  getAnalyticsFunnel,
  getAnalyticsRetention,
  getAgentRuntime,
  getArtifactEvaluations,
  getCapabilityGraph,
  getSecretAuditEvents,
  getTaskCoordinator,
  getTaskCosts,
  getTaskGraph,
  getSandboxStatus,
  getSecretStatus,
  listRecommendations,
  listTaskCollaborators,
  listGoalDeliverables,
  listGoalComments,
  listGoals,
  listHumanTasks,
  listTaskAgents,
  listTaskCollaboratorInvites,
  listTaskMemory,
  listTaskMessages,
  listTaskObjectiveIterations,
  removeTaskCollaborator,
  revokeTaskCollaboratorInvite,
  replanGoal,
  reconcileSandbox,
  retryCapabilityNode,
  streamGoal,
  teardownSandbox,
  trackAnalytics,
  upsertAgentRuntimePolicy,
  upsertTaskMemory,
  upsertSecret,
  reviseFoundationPack,
  type CoordinatorEvent,
  type CapabilityGraphRun,
  type CapabilityGraphNode,
  type AnalyticsErrorsResponse,
  type AnalyticsFunnelResponse,
  type AnalyticsRetentionResponse,
  type AgentRuntimeSnapshot,
  type SecretAuditEvent,
  type SecretStatusItem,
  type TaskCollaborator,
  type TaskCollaboratorInvite,
  type TaskCoordinatorSnapshot,
  type TaskCostEvent,
  type TaskCostSummary,
  type TaskGraph,
  type TaskGraphNode,
  type TaskAgent,
  type TaskMemoryEntry,
  type TaskMessage,
  type TaskObjectiveIteration,
} from '@/lib/api';
import type {
  BuildComment,
  DeliverableItem,
  GoalStatus,
  Goal,
  GoalType,
  HumanTask,
  SecretProfileStatus,
  SandboxLifecycleState,
} from '@/types';
import { GoalInput } from '@/components/GoalInput';
import { GoalCard } from '@/components/GoalCard';
import { ActivityFeed } from '@/components/ActivityFeed';
import { HumanTaskCard } from '@/components/HumanTaskCard';
import { ClerkTokenBridge } from '@/components/ClerkTokenBridge';
import { ModuleRenderer, type DashboardModule } from '@/components/dashboard/ModuleRenderer';
import { PHASE_CONTRACTS, type FounderPhase } from '@/components/dashboard/phase-contracts';
import {
  Card,
  EmptyState,
  Metric,
  PageShell,
  PrimaryButton,
  SectionHeader,
  SecondaryButton,
  Tabs,
  Timeline,
  type TimelineItem,
} from '@/components/dashboard/ui';

const ACTIVE_STATUSES = new Set(['planning', 'building', 'deploying', 'growing', 'operating']);
const PROVIDERS: SecretProfileStatus['provider'][] = ['anthropic', 'openai', 'github', 'stripe', 'resend'];
const PRODUCTIVITY_HEALTHY_STATUSES = new Set(['running', 'active', 'ready', 'completed']);
const EMPTY_TASK_AGENTS: TaskAgent[] = [];
const EMPTY_OBJECTIVE_ITERATIONS: TaskObjectiveIteration[] = [];
const CLERK_AUTH_ENABLED = process.env.NEXT_PUBLIC_ENABLE_CLERK_AUTH === 'true';
export const runtime = 'edge';
type WorkspaceTab = 'build-output' | 'approvals' | 'deliverables' | 'analytics' | 'settings';
const WORKSPACE_TABS: { key: WorkspaceTab; label: string }[] = [
  { key: 'build-output', label: 'Build Output' },
  { key: 'approvals', label: 'Approvals' },
  { key: 'deliverables', label: 'Deliverables' },
  { key: 'analytics', label: 'Analytics' },
  { key: 'settings', label: 'Settings' },
];
const FOUNDER_PHASE_ORDER: FounderPhase[] = ['INTENT', 'BLUEPRINT', 'PRE_EXECUTION', 'EXECUTION', 'APPROVAL', 'DELIVERY'];

function mapTaskStatusToGoalStatus(status: string): GoalStatus {
  if (status === 'pending') return 'queued';
  if (status === 'executing') return 'building';
  if (status === 'cancelled') return 'paused';
  if (status === 'failed') return 'failed';
  if (status === 'completed') return 'completed';
  if (status === 'planning') return 'planning';
  return 'building';
}

function mapTaskToGoal(task: {
  id: string;
  title: string;
  description: string;
  goalType: GoalType;
  status: string;
  currentStep: number | null;
  totalSteps: number | null;
  createdAt: string;
  updatedAt: string;
  checkpointState?: string;
  activePhase?: string;
  pendingCommentCount?: number;
  foundationStatus?: 'drafting' | 'needs_review' | 'approved' | 'superseded';
  foundationPackId?: string | null;
  outcomeStatus?: string | null;
  outcomeId?: string | null;
}): Goal {
  const totalSteps = task.totalSteps || 0;
  const currentStep = task.currentStep || 0;
  const progress = totalSteps > 0 ? Math.min(100, Math.round((currentStep / totalSteps) * 100)) : 0;

  return {
    id: task.id,
    title: task.title,
    description: task.description,
    type: task.goalType || 'custom',
    status: mapTaskStatusToGoalStatus(task.status),
    progress,
    currentStep: totalSteps > 0 ? `Step ${currentStep}/${totalSteps}` : 'Queued - waiting to start',
    totalSteps,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    checkpointState: (task.checkpointState as Goal['checkpointState']) || 'idle',
    activePhase: (task.activePhase as Goal['activePhase']) || 'define',
    pendingCommentCount: task.pendingCommentCount || 0,
    foundationStatus: task.foundationStatus || 'needs_review',
    foundationPackId: task.foundationPackId || null,
    outcomeStatus: task.outcomeStatus || null,
    outcomeId: task.outcomeId || null,
  };
}

function checkpointLabel(state?: Goal['checkpointState']): string {
  if (state === 'awaiting_input') return 'Awaiting Founder Input';
  if (state === 'replanning') return 'Replanning';
  if (state === 'resumed') return 'Resumed';
  return 'Running';
}

function toFiniteNumber(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toRoleLabel(role: string): string {
  return role
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function formatMetricValue(value?: number): string {
  if (!Number.isFinite(value)) return 'n/a';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number(value));
}

function formatUsd(value?: number): string {
  if (!Number.isFinite(value)) return '$0.00';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(Number(value));
}

function objectiveProgressPercent(current?: number, target?: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(target) || Number(target) <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((Number(current) / Number(target)) * 100)));
}

function resolveAgentProductivityScore(agent: TaskAgent, objectiveCycles: number): number {
  const metadata = agent.metadata || {};
  const explicitScore =
    toFiniteNumber(metadata.productivityScore) ?? toFiniteNumber(metadata.throughputScore) ?? toFiniteNumber(metadata.score);
  if (explicitScore !== null) {
    return Math.max(0, Math.min(100, Math.round(explicitScore)));
  }

  const normalizedStatus = String(agent.status || '').toLowerCase();
  const statusBase = PRODUCTIVITY_HEALTHY_STATUSES.has(normalizedStatus)
    ? 62
    : normalizedStatus === 'failed' || normalizedStatus === 'blocked'
      ? 28
      : 45;
  const outputBoost = agent.latestOutput ? Math.min(22, Math.round(agent.latestOutput.length / 36)) : 0;
  const cycleBoost = Math.min(16, Math.max(0, objectiveCycles) * 4);
  const assignmentBoost = Math.min(10, Math.max(0, toFiniteNumber(metadata.cycleAssigned) || 0) * 2);
  return Math.max(0, Math.min(100, statusBase + outputBoost + cycleBoost + assignmentBoost));
}

function resolveFounderPhase(goal?: Goal): FounderPhase {
  if (!goal) return 'INTENT';
  if (goal.status === 'queued') return 'BLUEPRINT';
  if (goal.status === 'planning' || goal.activePhase === 'define') return 'PRE_EXECUTION';
  if (goal.activePhase === 'deliver' || goal.status === 'completed') return 'DELIVERY';
  if (goal.activePhase === 'decide' || goal.checkpointState === 'awaiting_input' || goal.checkpointState === 'replanning') {
    return 'APPROVAL';
  }
  if (goal.activePhase === 'execute') return 'EXECUTION';
  return 'BLUEPRINT';
}

function founderPhaseIndex(phase: FounderPhase): number {
  return FOUNDER_PHASE_ORDER.indexOf(phase);
}

export default function CommandCenter() {
  const [isHydrating, setIsHydrating] = useState(true);
  const [selectedGoalId, setSelectedGoalId] = useState<string>('');
  const [commentDraft, setCommentDraft] = useState('');
  const [replanDraft, setReplanDraft] = useState('');
  const [commentsByGoal, setCommentsByGoal] = useState<Record<string, BuildComment[]>>({});
  const [secretsByProvider, setSecretsByProvider] = useState<Record<string, string>>({});
  const [secretStatus, setSecretStatus] = useState<Record<string, SecretStatusItem>>({});
  const [deliverablesByGoal, setDeliverablesByGoal] = useState<Record<string, DeliverableItem[]>>({});
  const [deliverableCursorByGoal, setDeliverableCursorByGoal] = useState<Record<string, string | null>>({});
  const [focusedDeliverableIndex, setFocusedDeliverableIndex] = useState(0);
  const [deliverablesFilter, setDeliverablesFilter] = useState<'all' | 'preview' | 'artifact'>('all');
  const [deliverablesLoading, setDeliverablesLoading] = useState(false);
  const [sandboxState, setSandboxState] = useState<SandboxLifecycleState>({ orphanPreviewCount: 0 });
  const [agentsByGoal, setAgentsByGoal] = useState<Record<string, TaskAgent[]>>({});
  const [objectiveIterationsByGoal, setObjectiveIterationsByGoal] = useState<Record<string, TaskObjectiveIteration[]>>({});
  const [productivityLoadingByGoal, setProductivityLoadingByGoal] = useState<Record<string, boolean>>({});
  const [collaboratorsByGoal, setCollaboratorsByGoal] = useState<Record<string, TaskCollaborator[]>>({});
  const [invitesByGoal, setInvitesByGoal] = useState<Record<string, TaskCollaboratorInvite[]>>({});
  const [collaboratorDraft, setCollaboratorDraft] = useState('');
  const [collaboratorRoleDraft, setCollaboratorRoleDraft] = useState<'viewer' | 'editor'>('viewer');
  const [inviteNoteDraft, setInviteNoteDraft] = useState('');
  const [coordinatorByGoal, setCoordinatorByGoal] = useState<Record<string, TaskCoordinatorSnapshot>>({});
  const [costByGoal, setCostByGoal] = useState<Record<string, { summary: TaskCostSummary; events: TaskCostEvent[] }>>({});
  const [graphByGoal, setGraphByGoal] = useState<Record<string, { graph: TaskGraph | null; nodes: TaskGraphNode[] }>>({});
  const [capabilityGraphByGoal, setCapabilityGraphByGoal] = useState<
    Record<string, { graph: CapabilityGraphRun | null; nodes: CapabilityGraphNode[] }>
  >({});
  const [runtimeByGoal, setRuntimeByGoal] = useState<Record<string, Record<string, AgentRuntimeSnapshot>>>({});
  const [qualityByGoal, setQualityByGoal] = useState<Record<string, { status: string; count: number; passed: number }>>({});
  const [memoryByGoal, setMemoryByGoal] = useState<Record<string, TaskMemoryEntry[]>>({});
  const [messagesByGoal, setMessagesByGoal] = useState<Record<string, TaskMessage[]>>({});
  const [secretAuditEvents, setSecretAuditEvents] = useState<SecretAuditEvent[]>([]);
  const [analyticsFunnel, setAnalyticsFunnel] = useState<AnalyticsFunnelResponse | null>(null);
  const [analyticsRetention, setAnalyticsRetention] = useState<AnalyticsRetentionResponse | null>(null);
  const [analyticsErrors, setAnalyticsErrors] = useState<AnalyticsErrorsResponse | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [initialLoadError, setInitialLoadError] = useState<string | null>(null);
  const [governanceLoadingByGoal, setGovernanceLoadingByGoal] = useState<Record<string, boolean>>({});
  const [runtimeLoadingByGoal, setRuntimeLoadingByGoal] = useState<Record<string, boolean>>({});
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('build-output');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const goals = useStore((s) => s.goals);
  const humanTasks = useStore((s) => s.humanTasks);
  const isConnected = useStore((s) => s.isConnected);
  const setGoals = useStore((s) => s.setGoals);
  const setHumanTasks = useStore((s) => s.setHumanTasks);
  const upsertHumanTask = useStore((s) => s.upsertHumanTask);
  const updateGoal = useStore((s) => s.updateGoal);
  const addActivity = useStore((s) => s.addActivity);
  const setConnected = useStore((s) => s.setConnected);

  const pendingTasks = humanTasks.filter((t) => t.status === 'pending');
  const cleanups = useRef<Map<string, () => void>>(new Map());
  const openStreamGoalIds = useRef<Set<string>>(new Set());
  const reconnectNoticeByGoal = useRef<Map<string, number>>(new Map());
  const productivityRefreshTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const selectedGoal = useMemo(
    () => goals.find((goal) => goal.id === selectedGoalId) || goals[0],
    [goals, selectedGoalId]
  );

  const activeGoals = useMemo(() => goals.filter((g) => ACTIVE_STATUSES.has(g.status)), [goals]);

  const deliverablesReady = useMemo(
    () => goals.filter((g) => g.previewUrl || g.status === 'completed').length,
    [goals]
  );

  const syncConnectedState = useCallback(() => {
    setConnected(openStreamGoalIds.current.size > 0);
  }, [setConnected]);

  const refreshComments = useCallback(async (goalId: string) => {
    try {
      const { comments } = await listGoalComments(goalId);
      setCommentsByGoal((prev) => ({ ...prev, [goalId]: comments }));
    } catch {
      // best effort refresh
    }
  }, []);

  const refreshDeliverables = useCallback(
    async (goalId: string, filter: 'all' | 'preview' | 'artifact' = deliverablesFilter) => {
      setDeliverablesLoading(true);
      try {
        const { deliverables, nextCursor } = await listGoalDeliverables(goalId, {
          type: filter === 'all' ? undefined : filter,
          limit: 20,
        });
        setDeliverablesByGoal((prev) => ({ ...prev, [goalId]: deliverables }));
        setDeliverableCursorByGoal((prev) => ({ ...prev, [goalId]: nextCursor }));
        setFocusedDeliverableIndex(0);
      } catch {
        // best effort refresh
      } finally {
        setDeliverablesLoading(false);
      }
    },
    [deliverablesFilter]
  );

  const refreshProductivity = useCallback(async (goalId: string) => {
    setProductivityLoadingByGoal((prev) => ({ ...prev, [goalId]: true }));
    try {
      const [agentResponse, objectiveResponse] = await Promise.all([
        listTaskAgents(goalId),
        listTaskObjectiveIterations(goalId),
      ]);
      setAgentsByGoal((prev) => ({ ...prev, [goalId]: agentResponse.agents }));
      setObjectiveIterationsByGoal((prev) => ({ ...prev, [goalId]: objectiveResponse.iterations }));
    } catch {
      // best effort refresh
    } finally {
      setProductivityLoadingByGoal((prev) => ({ ...prev, [goalId]: false }));
    }
  }, []);

  const refreshGovernance = useCallback(async (goalId: string) => {
    setGovernanceLoadingByGoal((prev) => ({ ...prev, [goalId]: true }));
    try {
      const [
        collaboratorResponse,
        inviteResponse,
        coordinatorResponse,
        costResponse,
        graphResponse,
        memoryResponse,
        messageResponse,
      ] = await Promise.all([
        listTaskCollaborators(goalId),
        listTaskCollaboratorInvites(goalId),
        getTaskCoordinator(goalId),
        getTaskCosts(goalId),
        getTaskGraph(goalId),
        listTaskMemory(goalId, { limit: 30 }),
        listTaskMessages(goalId, { limit: 30 }),
      ]);
      setCollaboratorsByGoal((prev) => ({ ...prev, [goalId]: collaboratorResponse.collaborators }));
      setInvitesByGoal((prev) => ({ ...prev, [goalId]: inviteResponse.invites }));
      setCoordinatorByGoal((prev) => ({ ...prev, [goalId]: coordinatorResponse }));
      setCostByGoal((prev) => ({ ...prev, [goalId]: costResponse }));
      setGraphByGoal((prev) => ({ ...prev, [goalId]: graphResponse }));
      setMemoryByGoal((prev) => ({ ...prev, [goalId]: memoryResponse.entries }));
      setMessagesByGoal((prev) => ({ ...prev, [goalId]: messageResponse.messages }));
    } catch {
      // best effort refresh
    } finally {
      setGovernanceLoadingByGoal((prev) => ({ ...prev, [goalId]: false }));
    }
  }, []);

  const refreshRuntimeHealth = useCallback(async (goalId: string) => {
    setRuntimeLoadingByGoal((prev) => ({ ...prev, [goalId]: true }));
    try {
      const capability = await getCapabilityGraph(goalId).catch(() => ({ graph: null, nodes: [] }));
      setCapabilityGraphByGoal((prev) => ({ ...prev, [goalId]: capability }));

      const agentRows = await listTaskAgents(goalId).then((response) => response.agents).catch(() => []);
      const runtimeEntries = await Promise.all(
        agentRows.slice(0, 8).map(async (agent) => {
          const response = await getAgentRuntime(goalId, agent.id).catch(() => null);
          return response?.runtime ? ([agent.id, response.runtime] as const) : null;
        })
      );
      const runtimeMap: Record<string, AgentRuntimeSnapshot> = {};
      for (const entry of runtimeEntries) {
        if (!entry) continue;
        runtimeMap[entry[0]] = entry[1];
      }
      setRuntimeByGoal((prev) => ({ ...prev, [goalId]: runtimeMap }));

      const deliverables = await listGoalDeliverables(goalId, { limit: 10 })
        .then((response) => response.deliverables)
        .catch(() => []);
      const artifactCandidate = deliverables.find((item) => item.type === 'artifact') || deliverables[0];
      if (artifactCandidate) {
        const evals = await getArtifactEvaluations(goalId, artifactCandidate.id).catch(() => null);
        if (evals) {
          setQualityByGoal((prev) => ({
            ...prev,
            [goalId]: {
              status: evals.qualityGateStatus,
              count: evals.totals.count,
              passed: evals.totals.passed,
            },
          }));
        }
      } else {
        setQualityByGoal((prev) => ({
          ...prev,
          [goalId]: {
            status: 'pending',
            count: 0,
            passed: 0,
          },
        }));
      }
    } finally {
      setRuntimeLoadingByGoal((prev) => ({ ...prev, [goalId]: false }));
    }
  }, []);

  const refreshAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    try {
      const [funnel, retention, errors] = await Promise.all([
        getAnalyticsFunnel(),
        getAnalyticsRetention({ windowDays: 7 }),
        getAnalyticsErrors(),
      ]);
      setAnalyticsFunnel(funnel);
      setAnalyticsRetention(retention);
      setAnalyticsErrors(errors);
    } catch {
      // best effort refresh
    } finally {
      setAnalyticsLoading(false);
    }
  }, []);

  const scheduleProductivityRefresh = useCallback(
    (goalId: string, delayMs = 500) => {
      const existing = productivityRefreshTimers.current.get(goalId);
      if (existing) clearTimeout(existing);

      const timer = setTimeout(() => {
        productivityRefreshTimers.current.delete(goalId);
        void refreshProductivity(goalId);
      }, delayMs);
      productivityRefreshTimers.current.set(goalId, timer);
    },
    [refreshProductivity]
  );

  const selectedGoalAgents = useMemo(
    () => (selectedGoal ? agentsByGoal[selectedGoal.id] || EMPTY_TASK_AGENTS : EMPTY_TASK_AGENTS),
    [selectedGoal, agentsByGoal]
  );
  const selectedGoalIterations = useMemo(
    () => (selectedGoal ? objectiveIterationsByGoal[selectedGoal.id] || EMPTY_OBJECTIVE_ITERATIONS : EMPTY_OBJECTIVE_ITERATIONS),
    [selectedGoal, objectiveIterationsByGoal]
  );
  const selectedGoalCollaborators = useMemo(
    () => (selectedGoal ? collaboratorsByGoal[selectedGoal.id] || [] : []),
    [selectedGoal, collaboratorsByGoal]
  );
  const selectedGoalInvites = useMemo(
    () => (selectedGoal ? invitesByGoal[selectedGoal.id] || [] : []),
    [selectedGoal, invitesByGoal]
  );
  const selectedGoalDeliverables = useMemo(
    () => (selectedGoal ? deliverablesByGoal[selectedGoal.id] || [] : []),
    [selectedGoal, deliverablesByGoal]
  );
  const selectedGoalCoordinator = useMemo(
    () => (selectedGoal ? coordinatorByGoal[selectedGoal.id] : undefined),
    [selectedGoal, coordinatorByGoal]
  );
  const selectedGoalCosts = useMemo(
    () => (selectedGoal ? costByGoal[selectedGoal.id] : undefined),
    [selectedGoal, costByGoal]
  );
  const selectedGoalGraph = useMemo(
    () => (selectedGoal ? graphByGoal[selectedGoal.id] : undefined),
    [selectedGoal, graphByGoal]
  );
  const selectedGoalCapability = useMemo(
    () => (selectedGoal ? capabilityGraphByGoal[selectedGoal.id] : undefined),
    [selectedGoal, capabilityGraphByGoal]
  );
  const selectedGoalRuntime = useMemo(
    () => (selectedGoal ? runtimeByGoal[selectedGoal.id] || {} : {}),
    [selectedGoal, runtimeByGoal]
  );
  const selectedGoalQuality = useMemo(
    () => (selectedGoal ? qualityByGoal[selectedGoal.id] : undefined),
    [selectedGoal, qualityByGoal]
  );
  const selectedGoalMemory = useMemo(
    () => (selectedGoal ? memoryByGoal[selectedGoal.id] || [] : []),
    [selectedGoal, memoryByGoal]
  );
  const selectedGoalMessages = useMemo(
    () => (selectedGoal ? messagesByGoal[selectedGoal.id] || [] : []),
    [selectedGoal, messagesByGoal]
  );
  const selectedFoundationPack = useMemo(
    () => (selectedGoal ? foundationByGoal[selectedGoal.id] || null : null),
    [selectedGoal, foundationByGoal]
  );
  const selectedRecommendations = useMemo(
    () => (selectedGoal ? recommendationsByGoal[selectedGoal.id] || [] : []),
    [selectedGoal, recommendationsByGoal]
  );
  const selectedMobileState = useMemo(
    () => (selectedGoal ? mobileByGoal[selectedGoal.id] : undefined),
    [selectedGoal, mobileByGoal]
  );
  const productivityLoading = Boolean(selectedGoal?.id && productivityLoadingByGoal[selectedGoal.id]);
  const governanceLoading = Boolean(selectedGoal?.id && governanceLoadingByGoal[selectedGoal.id]);
  const runtimeLoading = Boolean(selectedGoal?.id && runtimeLoadingByGoal[selectedGoal.id]);

  const selectedGoalAgentRows = useMemo(() => {
    const cycleCount = selectedGoalIterations.length;
    return selectedGoalAgents.map((agent) => {
      const metadata = agent.metadata || {};
      const completedActions =
        toFiniteNumber(metadata.stepsCompleted) ??
        toFiniteNumber(metadata.actionsCompleted) ??
        toFiniteNumber(metadata.executions) ??
        0;

      return {
        ...agent,
        productivityScore: resolveAgentProductivityScore(agent, cycleCount),
        completedActions: Math.max(0, Math.round(completedActions)),
      };
    });
  }, [selectedGoalAgents, selectedGoalIterations.length]);

  const averageAgentProductivity = useMemo(() => {
    if (selectedGoalAgentRows.length === 0) return 0;
    const total = selectedGoalAgentRows.reduce((sum, agent) => sum + agent.productivityScore, 0);
    return Math.round(total / selectedGoalAgentRows.length);
  }, [selectedGoalAgentRows]);

  const productiveAgentCount = useMemo(
    () =>
      selectedGoalAgentRows.filter((agent) => PRODUCTIVITY_HEALTHY_STATUSES.has(String(agent.status || '').toLowerCase())).length,
    [selectedGoalAgentRows]
  );

  const latestObjectiveIteration = selectedGoalIterations[0];
  const latestObjectivePercent = objectiveProgressPercent(
    latestObjectiveIteration?.currentValue,
    latestObjectiveIteration?.targetValue
  );
  const selectedGoalPendingApprovals = useMemo(
    () => (selectedGoal ? pendingTasks.some((task) => task.goalId === selectedGoal.id) : false),
    [selectedGoal, pendingTasks]
  );
  const founderPhase = useMemo(
    () => (selectedGoalPendingApprovals ? 'APPROVAL' : resolveFounderPhase(selectedGoal)),
    [selectedGoal, selectedGoalPendingApprovals]
  );
  const currentPhaseIndex = founderPhaseIndex(founderPhase);
  const metricsHaveActivity =
    pendingTasks.length > 0 ||
    deliverablesReady > 0 ||
    Boolean((selectedGoalCosts?.summary.totalTokens || 0) > 0 || (selectedGoalCosts?.summary.totalCostUsd || 0) > 0);
  const currentPhaseTimeline = useMemo<TimelineItem[]>(
    () => [
      {
        id: 'intent',
        title: 'Intent',
        summary: selectedGoal?.title || 'Define founder objective',
        detail: selectedGoal?.description || 'Create or select a goal to start a build blueprint.',
        status: currentPhaseIndex > 0 ? 'done' : 'active',
        defaultOpen: currentPhaseIndex <= 0,
      },
      {
        id: 'blueprint',
        title: 'Blueprint',
        summary: 'Preview scope, phases, and guardrails',
        detail: selectedGoal ? selectedGoal.currentStep : 'Blueprint appears after your first goal prompt.',
        status: currentPhaseIndex > 1 ? 'done' : currentPhaseIndex === 1 ? 'active' : 'upcoming',
        defaultOpen: currentPhaseIndex === 1,
      },
      {
        id: 'execution',
        title: 'Execution',
        summary: 'Begin development and stream live output',
        detail: selectedGoal?.previewUrl ? selectedGoal.previewUrl : 'Build output will stream once execution starts.',
        status: currentPhaseIndex > 3 ? 'done' : currentPhaseIndex === 3 ? 'active' : 'upcoming',
        defaultOpen: currentPhaseIndex === 3,
      },
      {
        id: 'approval',
        title: 'Approval',
        summary: 'Review artifacts and checkpoints',
        detail: pendingTasks.length > 0 ? `${pendingTasks.length} approvals pending` : 'No open founder approvals.',
        status: currentPhaseIndex > 4 ? 'done' : currentPhaseIndex === 4 ? 'active' : 'upcoming',
        defaultOpen: currentPhaseIndex === 4,
      },
      {
        id: 'delivery',
        title: 'Delivery',
        summary: 'Release handoff and final deliverables',
        detail: deliverablesReady > 0 ? `${deliverablesReady} goals with deliverables` : 'Delivery unlocks after approval.',
        status: currentPhaseIndex === 5 ? 'active' : 'upcoming',
        defaultOpen: currentPhaseIndex === 5,
      },
    ],
    [selectedGoal, currentPhaseIndex, pendingTasks.length, deliverablesReady]
  );

  const attachStream = useCallback(
    (goalId: string) => {
      if (cleanups.current.has(goalId)) return;

      const goal = useStore.getState().goals.find((g) => g.id === goalId);
      const goalTitle = goal?.title || goalId;

      const cleanup = streamGoal(goalId, {
        onStatus: (data) => {
          updateGoal(goalId, {
            status: mapTaskStatusToGoalStatus(data.status),
            currentStep: data.message || data.status,
            checkpointState: (data.checkpointState as Goal['checkpointState']) || 'running',
            activePhase: (data.activePhase as Goal['activePhase']) || 'execute',
            updatedAt: new Date().toISOString(),
          });
          addActivity({
            id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            goalId,
            goalTitle,
            type: 'info',
            milestoneType: 'system',
            message: data.message || `Status: ${data.status}`,
            timestamp: new Date().toISOString(),
          });
        },

        onPlan: (data) => {
          const steps = data.plan.steps;
          const totalSteps = data.totalSteps || steps.length;
          updateGoal(goalId, {
            status: 'planning',
            totalSteps,
            progress: 5,
            currentStep: `Planning: ${steps.length} steps identified`,
            activePhase: 'define',
            checkpointState: 'running',
            updatedAt: new Date().toISOString(),
          });
          addActivity({
            id: `act_${Date.now()}_plan`,
            goalId,
            goalTitle,
            type: 'step',
            milestoneType: 'plan',
            message: `Plan created with ${steps.length} steps`,
            detail: steps.map((s, i) => `${i + 1}. ${s.description}`).join(' | '),
            timestamp: new Date().toISOString(),
          });
          scheduleProductivityRefresh(goalId, 300);
        },

        onStep: (data) => {
          const total = data.totalSteps || useStore.getState().goals.find((g) => g.id === goalId)?.totalSteps || 0;
          const rawProgress = total > 0 ? Math.round((data.stepNumber / total) * 100) : 0;
          const progress = data.status === 'completed' ? rawProgress : Math.min(rawProgress, 95);

          updateGoal(goalId, {
            status: 'building',
            totalSteps: total || undefined,
            progress: Math.max(0, Math.min(progress, 100)),
            currentStep: data.description || `Step ${data.stepNumber}`,
            activePhase: (data.activePhase as Goal['activePhase']) || 'execute',
            checkpointState: (data.checkpointState as Goal['checkpointState']) || 'running',
            updatedAt: new Date().toISOString(),
          });

          addActivity({
            id: `act_${Date.now()}_s${data.stepNumber}`,
            goalId,
            goalTitle,
            type: data.status === 'completed' ? 'success' : 'step',
            milestoneType: 'execute',
            message: `Step ${data.stepNumber}: ${data.description}`,
            detail: `${data.action} - ${data.status}`,
            timestamp: new Date().toISOString(),
          });
          scheduleProductivityRefresh(goalId, 750);
        },

        onArtifact: (data) => {
          addActivity({
            id: `act_${Date.now()}_art`,
            goalId,
            goalTitle,
            type: 'success',
            milestoneType: 'deliver',
            message: `Artifact ready: ${data.filename}`,
            detail: `${(data.size / 1024).toFixed(1)}KB`,
            timestamp: new Date().toISOString(),
          });
        },

        onPreview: (data) => {
          const absolutePreviewUrl = data.previewUrl.startsWith('http') ? data.previewUrl : `${API_BASE}${data.previewUrl}`;

          updateGoal(goalId, {
            previewUrl: absolutePreviewUrl,
            latestDemoUrl: absolutePreviewUrl,
            updatedAt: new Date().toISOString(),
          });

          addActivity({
            id: `act_${Date.now()}_preview`,
            goalId,
            goalTitle,
            type: 'success',
            milestoneType: 'preview',
            message: 'Live preview available',
            detail: absolutePreviewUrl,
            timestamp: new Date().toISOString(),
          });
          void trackAnalytics([
            { name: 'deliverable_preview_opened', properties: { goalId, previewId: data.previewId, status: data.status } },
          ]).catch(() => {});
        },

        onHumanTask: (task) => {
          const mapped: HumanTask = {
            ...task,
            context: task.context || '',
          };
          upsertHumanTask(mapped);

          addActivity({
            id: `act_${Date.now()}_human`,
            goalId,
            goalTitle,
            type: 'warning',
            milestoneType: 'approval',
            message: `Approval needed: ${task.task}`,
            detail: task.reason,
            timestamp: new Date().toISOString(),
          });
        },

        onCheckpoint: (data) => {
          updateGoal(goalId, {
            checkpointState: 'awaiting_input',
            activePhase: (data.phase as Goal['activePhase']) || 'execute',
            pendingCommentCount: data.pendingCommentCount,
            updatedAt: new Date().toISOString(),
          });

          addActivity({
            id: `act_${Date.now()}_checkpoint`,
            goalId,
            goalTitle,
            type: 'warning',
            milestoneType: 'approval',
            message: `Checkpoint reached (${data.phase})`,
            detail: data.message || 'Founder comments and PRD changes will be applied now.',
            timestamp: new Date().toISOString(),
          });
        },

        onCommentQueued: (data) => {
          updateGoal(goalId, {
            pendingCommentCount: (useStore.getState().goals.find((g) => g.id === goalId)?.pendingCommentCount || 0) + 1,
          });

          addActivity({
            id: `act_${Date.now()}_comment`,
            goalId,
            goalTitle,
            type: 'info',
            milestoneType: 'define',
            message: `Comment queued for checkpoint: ${data.intent}`,
            detail: data.message,
            timestamp: new Date().toISOString(),
          });

          refreshComments(goalId);
        },

        onReplanApplied: (data) => {
          updateGoal(goalId, {
            checkpointState: 'resumed',
            pendingCommentCount: 0,
            totalSteps: data.newTotalSteps,
          });

          addActivity({
            id: `act_${Date.now()}_replan`,
            goalId,
            goalTitle,
            type: 'success',
            milestoneType: 'plan',
            message: 'Checkpoint replan applied',
            detail: data.summary,
            timestamp: new Date().toISOString(),
          });

          refreshComments(goalId);
        },

        onDemoStageReady: (data) => {
          if (data.previewUrl) {
            const absolutePreviewUrl = data.previewUrl.startsWith('http') ? data.previewUrl : `${API_BASE}${data.previewUrl}`;
            updateGoal(goalId, { latestDemoUrl: absolutePreviewUrl, previewUrl: absolutePreviewUrl });
          }

          addActivity({
            id: `act_${Date.now()}_demo`,
            goalId,
            goalTitle,
            type: 'success',
            milestoneType: 'deliver',
            message: `Demo stage ready: ${data.stage}`,
            detail: data.previewUrl || data.namespace || 'Cloudflare managed sandbox ready',
            timestamp: new Date().toISOString(),
          });
        },

        onSecretsMissing: (data) => {
          addActivity({
            id: `act_${Date.now()}_secret_miss`,
            goalId,
            goalTitle,
            type: 'error',
            milestoneType: 'system',
            message: `Missing secrets: ${data.missingProviders.join(', ')}`,
            detail: data.message,
            timestamp: new Date().toISOString(),
          });
        },

        onCoordinatorStatus: (data) => {
          setCoordinatorByGoal((prev) => {
            const current = prev[goalId] || { status: 'running', coordinator: {}, events: [] };
            const coordinator = {
              ...current.coordinator,
              ...data,
            };
            const event: CoordinatorEvent = {
              id: String(data.eventId || `coord_${Date.now()}`),
              type: 'status',
              severity: data.status === 'escalated' ? 'warning' : 'info',
              summary: String(data.summary || 'Coordinator update'),
              payload: data,
              createdAt: String(data.at || new Date().toISOString()),
            };
            return {
              ...prev,
              [goalId]: {
                status: String(data.status || current.status),
                coordinator,
                events: [event, ...(current.events || [])].slice(0, 40),
              },
            };
          });

          addActivity({
            id: `act_${Date.now()}_coord`,
            goalId,
            goalTitle,
            type: data.status === 'escalated' ? 'warning' : 'info',
            milestoneType: 'system',
            message: `Coordinator: ${String(data.summary || 'update')}`,
            timestamp: new Date().toISOString(),
          });
        },

        onCoordinatorEscalation: (data) => {
          addActivity({
            id: `act_${Date.now()}_escalation`,
            goalId,
            goalTitle,
            type: 'warning',
            milestoneType: 'approval',
            message: 'Coordinator escalation raised',
            detail: String(data.reason || data.recommended || 'Manual intervention required'),
            timestamp: new Date().toISOString(),
          });
          void refreshGovernance(goalId);
        },

        onNodeStarted: (data) => {
          addActivity({
            id: `act_${Date.now()}_node_started`,
            goalId,
            goalTitle,
            type: 'info',
            milestoneType: 'execute',
            message: `Node started: ${data.capabilityNodeId || `step_${data.stepNumber}`}`,
            detail: `${data.action} · evaluators ${(data.evaluators || []).join(', ') || 'readability'}`,
            timestamp: new Date().toISOString(),
          });
        },

        onNodeEvaluated: (data) => {
          addActivity({
            id: `act_${Date.now()}_node_eval`,
            goalId,
            goalTitle,
            type: data.passed ? 'success' : 'warning',
            milestoneType: data.passed ? 'deliver' : 'approval',
            message: `Node evaluated: ${data.capabilityNodeId || `step_${data.stepNumber}`}`,
            detail: `score ${Math.round(data.score * 100)} / min ${Math.round(data.minScore * 100)} · ${data.summary || ''}`.trim(),
            timestamp: new Date().toISOString(),
          });
          void refreshRuntimeHealth(goalId);
        },

        onNodeFailedQualityGate: (data) => {
          addActivity({
            id: `act_${Date.now()}_node_qg_fail`,
            goalId,
            goalTitle,
            type: 'warning',
            milestoneType: 'approval',
            message: `Quality gate failed for ${data.capabilityNodeId || `step_${data.stepNumber}`}`,
            detail: `score ${Math.round(data.score * 100)} / min ${Math.round(data.minScore * 100)}${data.summary ? ` · ${data.summary}` : ''}`,
            timestamp: new Date().toISOString(),
          });
          void refreshRuntimeHealth(goalId);
        },

        onNodeRetried: (data) => {
          addActivity({
            id: `act_${Date.now()}_node_retry`,
            goalId,
            goalTitle,
            type: 'warning',
            milestoneType: 'execute',
            message: `Node retry queued: ${data.capabilityNodeId || `step_${data.stepNumber}`}`,
            detail: `attempt ${data.attempt} · ${data.reason}`,
            timestamp: new Date().toISOString(),
          });
        },

        onRuntimePolicyViolation: (data) => {
          addActivity({
            id: `act_${Date.now()}_runtime_violation`,
            goalId,
            goalTitle,
            type: 'error',
            milestoneType: 'system',
            message: `Runtime policy violation on ${data.capabilityNodeId || `step_${data.stepNumber}`}`,
            detail: data.reason,
            timestamp: new Date().toISOString(),
          });
          void refreshRuntimeHealth(goalId);
        },

        onComplete: (data) => {
          updateGoal(goalId, {
            status: 'completed',
            progress: 100,
            currentStep: 'Completed',
            checkpointState: 'idle',
            pendingCommentCount: 0,
            updatedAt: new Date().toISOString(),
          });
          addActivity({
            id: `act_${Date.now()}_done`,
            goalId,
            goalTitle,
            type: 'success',
            milestoneType: 'deliver',
            message: 'Goal delivered',
            detail: `${data.totalTokens} tokens | ${formatUsd((Number(data.totalCostCents || 0) || 0) / 100)} | ${data.duration}s`,
            timestamp: new Date().toISOString(),
          });
          void trackAnalytics([{ name: 'goal_completed', properties: { goalId, totalTokens: data.totalTokens } }]).catch(() => {});
          void refreshAnalytics();
          void refreshProductivity(goalId);
          void refreshGovernance(goalId);
          void refreshRuntimeHealth(goalId);
          cleanups.current.delete(goalId);
          openStreamGoalIds.current.delete(goalId);
          syncConnectedState();
        },

        onError: (data) => {
          updateGoal(goalId, {
            status: 'failed',
            currentStep: `Error: ${data.error}`,
            checkpointState: 'idle',
            updatedAt: new Date().toISOString(),
          });
          addActivity({
            id: `act_${Date.now()}_err`,
            goalId,
            goalTitle,
            type: 'error',
            milestoneType: 'system',
            message: `Failed: ${data.error}`,
            timestamp: new Date().toISOString(),
          });
          void refreshRuntimeHealth(goalId);
        },

        onConnectionState: (connection) => {
          if (connection.state === 'open') {
            openStreamGoalIds.current.add(goalId);
            reconnectNoticeByGoal.current.delete(goalId);
            syncConnectedState();
            return;
          }

          openStreamGoalIds.current.delete(goalId);
          syncConnectedState();

          if (connection.state === 'reconnecting') {
            const now = Date.now();
            const previous = reconnectNoticeByGoal.current.get(goalId) || 0;
            if (now - previous > 5000) {
              reconnectNoticeByGoal.current.set(goalId, now);
              addActivity({
                id: `act_${Date.now()}_reconnect`,
                goalId,
                goalTitle,
                type: 'warning',
                milestoneType: 'system',
                message: `Stream reconnecting (attempt ${connection.attempt})`,
                detail: `Retry in ${Math.max(1, Math.round((connection.nextRetryMs || 0) / 1000))}s`,
                timestamp: new Date().toISOString(),
              });
            }
          }
        },
      });

      cleanups.current.set(goalId, cleanup);
    },
    [updateGoal, addActivity, upsertHumanTask, syncConnectedState, refreshAnalytics, refreshComments, scheduleProductivityRefresh, refreshProductivity, refreshGovernance, refreshRuntimeHealth]
  );

  useEffect(() => {
    const map = cleanups.current;
    const openStreams = openStreamGoalIds.current;
    const reconnectMap = reconnectNoticeByGoal.current;
    const timers = productivityRefreshTimers.current;
    return () => {
      map.forEach((cleanup) => cleanup());
      map.clear();
      openStreams.clear();
      reconnectMap.clear();
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
      setConnected(false);
    };
  }, [setConnected]);

  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      try {
        setInitialLoadError(null);
        const { tasks } = await listGoals(100);
        if (cancelled) return;

        const mappedGoals = tasks.map(mapTaskToGoal);
        setGoals(mappedGoals);
        void refreshAnalytics();

        const [humanTaskResponse, secretResponse, secretAuditResponse] = await Promise.allSettled([
          listHumanTasks(),
          getSecretStatus(),
          getSecretAuditEvents(20),
          getBillingCredits(),
          getBillingLedger(80),
        ]);
        if (cancelled) return;

        if (humanTaskResponse.status === 'fulfilled') {
          setHumanTasks(humanTaskResponse.value.humanTasks);
        } else {
          addActivity({
            id: `act_${Date.now()}_hydrate_human_warn`,
            type: 'warning',
            milestoneType: 'system',
            message: `Human tasks unavailable: ${humanTaskResponse.reason instanceof Error ? humanTaskResponse.reason.message : 'Unknown error'}`,
            timestamp: new Date().toISOString(),
          });
        }

        if (secretResponse.status === 'fulfilled') {
          const statusMap: Record<string, SecretStatusItem> = {};
          for (const entry of secretResponse.value.secrets) statusMap[entry.provider] = entry;
          setSecretStatus(statusMap);
        } else {
          setSecretStatus({});
          addActivity({
            id: `act_${Date.now()}_hydrate_secret_warn`,
            type: 'warning',
            milestoneType: 'system',
            message: `Secret status unavailable: ${secretResponse.reason instanceof Error ? secretResponse.reason.message : 'Unknown error'}`,
            timestamp: new Date().toISOString(),
          });
        }

        if (secretAuditResponse.status === 'fulfilled') {
          setSecretAuditEvents(secretAuditResponse.value.events);
        } else {
          setSecretAuditEvents([]);
          addActivity({
            id: `act_${Date.now()}_hydrate_audit_warn`,
            type: 'warning',
            milestoneType: 'system',
            message: `Secret audit unavailable: ${secretAuditResponse.reason instanceof Error ? secretAuditResponse.reason.message : 'Unknown error'}`,
            timestamp: new Date().toISOString(),
          });
        }

        if (mappedGoals[0]) {
          setSelectedGoalId(mappedGoals[0].id);
          refreshComments(mappedGoals[0].id);
          refreshDeliverables(mappedGoals[0].id);
          refreshProductivity(mappedGoals[0].id);
          refreshGovernance(mappedGoals[0].id);
          refreshRuntimeHealth(mappedGoals[0].id);
        }

        mappedGoals
          .filter((g) => ACTIVE_STATUSES.has(g.status))
          .forEach((g) => {
            attachStream(g.id);
          });
      } catch (error) {
        const baseMessage = error instanceof Error ? error.message : 'Unknown error';
        const authMessage =
          isApiError(error) && error.status === 401
            ? 'Authentication required. Sign in with Clerk and reload the command center.'
            : `Failed to load initial state: ${baseMessage}`;
        setInitialLoadError(authMessage);
        addActivity({
          id: `act_${Date.now()}_hydrate_err`,
          type: 'error',
          milestoneType: 'system',
          message: authMessage,
          timestamp: new Date().toISOString(),
        });
      } finally {
        if (!cancelled) setIsHydrating(false);
      }
    };

    hydrate();

    return () => {
      cancelled = true;
    };
  }, [setGoals, setHumanTasks, attachStream, addActivity, refreshComments, refreshDeliverables, refreshProductivity, refreshGovernance, refreshRuntimeHealth, refreshAnalytics]);

  useEffect(() => {
    if (selectedGoal?.id) {
      refreshComments(selectedGoal.id);
      refreshDeliverables(selectedGoal.id, deliverablesFilter);
      refreshProductivity(selectedGoal.id);
      refreshGovernance(selectedGoal.id);
      refreshRuntimeHealth(selectedGoal.id);
    }
  }, [selectedGoal?.id, refreshComments, refreshDeliverables, deliverablesFilter, refreshProductivity, refreshGovernance, refreshRuntimeHealth]);

  useEffect(() => {
    const timer = setInterval(() => {
      void refreshAnalytics();
    }, 30_000);
    return () => clearInterval(timer);
  }, [refreshAnalytics]);

  useEffect(() => {
    let cancelled = false;
    const refreshSandbox = async () => {
      if (!selectedGoal?.id) return;
      try {
        const status = await getSandboxStatus(USER_ID);
        if (cancelled) return;
        setSandboxState({
          sandboxId: status.sandbox?.id,
          namespace: status.sandbox?.namespace,
          status: status.sandbox?.status,
          orphanPreviewCount: status.monitoring.orphanPreviewCount,
          updatedAt: new Date().toISOString(),
        });
      } catch {
        // best effort
      }
    };
    refreshSandbox();
    return () => {
      cancelled = true;
    };
  }, [selectedGoal?.id]);

  const handleGoalCreated = useCallback(
    (goalId: string) => {
      setSelectedGoalId(goalId);
      attachStream(goalId);
      void trackAnalytics([{ name: 'goal_created', properties: { goalId } }, { name: 'goal_stream_connected', properties: { goalId } }]).catch(() => {});
      void refreshAnalytics();
      refreshComments(goalId);
      refreshDeliverables(goalId, deliverablesFilter);
      refreshProductivity(goalId);
      refreshGovernance(goalId);
      refreshRuntimeHealth(goalId);
    },
    [attachStream, refreshAnalytics, refreshComments, refreshDeliverables, deliverablesFilter, refreshProductivity, refreshGovernance, refreshRuntimeHealth]
  );

  const submitComment = useCallback(async () => {
    const goal = selectedGoal;
    if (!goal || !commentDraft.trim()) return;
    const message = commentDraft.trim();
    setCommentDraft('');
    await createGoalComment(goal.id, message, 'note');
    await trackAnalytics([{ name: 'comment_queued', properties: { goalId: goal.id } }]).catch(() => {});
    await refreshComments(goal.id);
  }, [commentDraft, selectedGoal, refreshComments]);

  const submitReplan = useCallback(async () => {
    const goal = selectedGoal;
    if (!goal || !replanDraft.trim()) return;
    const prdDelta = replanDraft.trim();
    setReplanDraft('');
    await replanGoal(goal.id, prdDelta);
    await trackAnalytics([{ name: 'replan_queued', properties: { goalId: goal.id } }]).catch(() => {});
    await refreshComments(goal.id);
  }, [replanDraft, selectedGoal, refreshComments]);

  const saveSecret = useCallback(async (provider: SecretProfileStatus['provider']) => {
    const value = (secretsByProvider[provider] || '').trim();
    if (!value) return;
    await upsertSecret(provider, value);
    await trackAnalytics([{ name: 'secret_upsert', properties: { provider } }]).catch(() => {});
    setSecretsByProvider((prev) => ({ ...prev, [provider]: '' }));
    const latest = await getSecretStatus();
    const map: Record<string, SecretStatusItem> = {};
    for (const entry of latest.secrets) map[entry.provider] = entry;
    setSecretStatus(map);
    const audit = await getSecretAuditEvents(20);
    setSecretAuditEvents(audit.events);
  }, [secretsByProvider]);

  const handleReconcileSandbox = useCallback(async () => {
    const result = await reconcileSandbox(USER_ID);
    await trackAnalytics([{ name: 'sandbox_reconcile', properties: { created: result.created } }]).catch(() => {});
    setSandboxState((prev) => ({
      ...prev,
      sandboxId: result.sandboxId,
      namespace: result.namespace,
      status: result.status,
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const handleTeardownSandbox = useCallback(async () => {
    if (!sandboxState.sandboxId) return;
    const result = await teardownSandbox(sandboxState.sandboxId);
    await trackAnalytics([{ name: 'sandbox_teardown', properties: { sandboxId: sandboxState.sandboxId } }]).catch(() => {});
    setSandboxState((prev) => ({
      ...prev,
      status: result.status,
      updatedAt: new Date().toISOString(),
    }));
  }, [sandboxState.sandboxId]);

  const handleAddCollaborator = useCallback(async () => {
    if (!selectedGoal || !collaboratorDraft.trim()) return;
    const userId = collaboratorDraft.trim().toLowerCase();
    await addTaskCollaborator(selectedGoal.id, userId, collaboratorRoleDraft);
    await trackAnalytics([{ name: 'collaborator_added', properties: { goalId: selectedGoal.id, role: collaboratorRoleDraft } }]).catch(() => {});
    setCollaboratorDraft('');
    await refreshGovernance(selectedGoal.id);
  }, [selectedGoal, collaboratorDraft, collaboratorRoleDraft, refreshGovernance]);

  const handleCreateInvite = useCallback(async () => {
    if (!selectedGoal || !collaboratorDraft.trim()) return;
    const inviteeUserId = collaboratorDraft.trim().toLowerCase();
    await createTaskCollaboratorInvite(selectedGoal.id, {
      inviteeUserId,
      role: collaboratorRoleDraft,
      note: inviteNoteDraft.trim() || undefined,
      expiresInHours: 168,
    });
    await trackAnalytics([{ name: 'collaborator_invite_created', properties: { goalId: selectedGoal.id, role: collaboratorRoleDraft } }]).catch(() => {});
    setCollaboratorDraft('');
    setInviteNoteDraft('');
    await refreshGovernance(selectedGoal.id);
  }, [selectedGoal, collaboratorDraft, collaboratorRoleDraft, inviteNoteDraft, refreshGovernance]);

  const handleAcceptInvite = useCallback(
    async (inviteId: string) => {
      if (!selectedGoal) return;
      await acceptTaskCollaboratorInvite(selectedGoal.id, inviteId);
      await trackAnalytics([{ name: 'collaborator_invite_accepted', properties: { goalId: selectedGoal.id } }]).catch(() => {});
      await refreshGovernance(selectedGoal.id);
    },
    [selectedGoal, refreshGovernance]
  );

  const handleRevokeInvite = useCallback(
    async (inviteId: string) => {
      if (!selectedGoal) return;
      await revokeTaskCollaboratorInvite(selectedGoal.id, inviteId);
      await trackAnalytics([{ name: 'collaborator_invite_revoked', properties: { goalId: selectedGoal.id } }]).catch(() => {});
      await refreshGovernance(selectedGoal.id);
    },
    [selectedGoal, refreshGovernance]
  );

  const handleRemoveCollaborator = useCallback(
    async (userId: string) => {
      if (!selectedGoal) return;
      await removeTaskCollaborator(selectedGoal.id, userId);
      await trackAnalytics([{ name: 'collaborator_removed', properties: { goalId: selectedGoal.id } }]).catch(() => {});
      await refreshGovernance(selectedGoal.id);
    },
    [selectedGoal, refreshGovernance]
  );

  const handleGenerateGraph = useCallback(async () => {
    if (!selectedGoal) return;
    await decomposeTaskGraph(selectedGoal.id, {});
    await trackAnalytics([{ name: 'task_graph_decomposed', properties: { goalId: selectedGoal.id } }]).catch(() => {});
    await refreshGovernance(selectedGoal.id);
  }, [selectedGoal, refreshGovernance]);

  const handleCompileCapability = useCallback(async () => {
    if (!selectedGoal) return;
    await compileCapabilityGraph(selectedGoal.id, {});
    await trackAnalytics([{ name: 'capability_graph_compiled', properties: { goalId: selectedGoal.id } }]).catch(() => {});
    await refreshRuntimeHealth(selectedGoal.id);
  }, [selectedGoal, refreshRuntimeHealth]);

  const handleRetryCapability = useCallback(async () => {
    if (!selectedGoal) return;
    const preferred =
      (selectedGoalCapability?.nodes || []).find((node) => String(node.status || '').toLowerCase() === 'failed') ||
      (selectedGoalCapability?.nodes || []).find((node) => Boolean(node.lastError)) ||
      selectedGoalCapability?.nodes?.[0];
    if (!preferred) return;
    await retryCapabilityNode(selectedGoal.id, preferred.id || preferred.nodeKey);
    await trackAnalytics([{ name: 'capability_node_retried', properties: { goalId: selectedGoal.id, nodeKey: preferred.nodeKey } }]).catch(() => {});
    await refreshRuntimeHealth(selectedGoal.id);
  }, [selectedGoal, selectedGoalCapability, refreshRuntimeHealth]);

  const handleEnforceRuntimePolicy = useCallback(async () => {
    if (!selectedGoal || selectedGoalAgentRows.length === 0) return;
    const agent = selectedGoalAgentRows[0];
    await upsertAgentRuntimePolicy(selectedGoal.id, agent.id, {
      status: 'ready',
      reason: 'Founder enforced runtime guardrails from command center.',
      resourceBudget: {
        cpuSeconds: 240,
        memoryMb: 768,
        maxWallClockSeconds: 420,
        maxTokens: 18000,
      },
      egressPolicy: {
        mode: 'allowlist',
        hosts: ['api.anthropic.com', 'api.openai.com'],
      },
      secretScopePolicy: {
        providers: ['anthropic', 'openai'],
        mintTtlSeconds: 900,
      },
    });
    await trackAnalytics([{ name: 'runtime_policy_enforced', properties: { goalId: selectedGoal.id, agentId: agent.id } }]).catch(() => {});
    await refreshRuntimeHealth(selectedGoal.id);
  }, [selectedGoal, selectedGoalAgentRows, refreshRuntimeHealth]);

  const handleSeedMemory = useCallback(async () => {
    if (!selectedGoal) return;
    const agent = selectedGoalAgentRows[0];
    if (!agent) return;
    await upsertTaskMemory(selectedGoal.id, {
      agentId: agent.id,
      key: 'founder_context',
      value: {
        note: 'Founder context synchronized from command center.',
        at: new Date().toISOString(),
      },
      scope: 'task',
    });
    await refreshGovernance(selectedGoal.id);
  }, [selectedGoal, selectedGoalAgentRows, refreshGovernance]);

  const handleLoadMoreDeliverables = useCallback(async () => {
    if (!selectedGoal) return;
    const cursor = deliverableCursorByGoal[selectedGoal.id];
    if (!cursor) return;
    setDeliverablesLoading(true);
    try {
      const { deliverables, nextCursor } = await listGoalDeliverables(selectedGoal.id, {
        type: deliverablesFilter === 'all' ? undefined : deliverablesFilter,
        limit: 20,
        cursor,
      });
      setDeliverablesByGoal((prev) => ({
        ...prev,
        [selectedGoal.id]: [...(prev[selectedGoal.id] || []), ...deliverables],
      }));
      setDeliverableCursorByGoal((prev) => ({ ...prev, [selectedGoal.id]: nextCursor }));
    } finally {
      setDeliverablesLoading(false);
    }
  }, [selectedGoal, deliverableCursorByGoal, deliverablesFilter]);

  const handleSendCoordinatorMessage = useCallback(async () => {
    if (!selectedGoal || selectedGoalAgentRows.length === 0) return;
    const sourceAgent = selectedGoalAgentRows[0];
    await createTaskMessage(selectedGoal.id, {
      fromAgentId: sourceAgent.id,
      toAgentId: 'coordinator',
      type: 'progress_update',
      payload: {
        summary: 'Founder requested coordinator sync from UI.',
        sentAt: new Date().toISOString(),
      },
    });
    await refreshGovernance(selectedGoal.id);
  }, [selectedGoal, selectedGoalAgentRows, refreshGovernance]);

  const openGoalComposer = () => {
    setSelectedGoalId('');
    setWorkspaceTab('build-output');
  };

  const hasVisibleModules = (modules: DashboardModule[]) =>
    modules.some((module) => PHASE_CONTRACTS[founderPhase].visibleModules.includes(module.key));

  const composerModules: DashboardModule[] = [
    {
      key: 'Composer',
      renderModule: () => <GoalInput onGoalCreated={handleGoalCreated} />,
    },
    {
      key: 'Suggestions',
      renderModule: () => (
        <Card>
          <SectionHeader
            title="Launch Suggestions"
            subtitle="Use one of these patterns to keep the founder path obvious."
          />
          <div className="flex flex-wrap gap-1.5">
            <SecondaryButton type="button">Ship a conversion-first landing flow</SecondaryButton>
            <SecondaryButton type="button">Preview a dashboard blueprint before build</SecondaryButton>
            <SecondaryButton type="button">Launch a guided demo-to-delivery loop</SecondaryButton>
          </div>
        </Card>
      ),
    },
  ];

  const timelineModules: DashboardModule[] = [
    {
      key: 'Timeline',
      renderModule: () => (
        <Card>
          <SectionHeader title="Current Phase Timeline" subtitle="Intent -> Blueprint -> Execution -> Approval -> Delivery" />
          <Timeline items={currentPhaseTimeline} />
        </Card>
      ),
    },
  ];

  const workspaceModules: Record<WorkspaceTab, DashboardModule[]> = {
    'build-output': [
      {
        key: 'LiveBuild',
        renderModule: () => (
          <div className="grid grid-cols-1 xl:grid-cols-[320px_1fr] gap-3">
            <Card className="min-h-0">
              <SectionHeader title="Build Queue" subtitle={`${goals.length} total goals`} />
              <div className="space-y-2 overflow-y-auto max-h-[420px] pr-1">
                {isHydrating ? (
                  <p className="mono-face text-xs text-[var(--muted-foreground)]">Loading founder workspace...</p>
                ) : goals.length === 0 ? (
                  <EmptyState
                    title="No activity yet"
                    description="Create or select a goal to preview a build blueprint."
                    actionLabel="Create Goal"
                    onAction={openGoalComposer}
                  />
                ) : (
                  goals.map((goal) => (
                    <div
                      key={goal.id}
                      onClick={() => setSelectedGoalId(goal.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') setSelectedGoalId(goal.id);
                      }}
                      role="button"
                      tabIndex={0}
                      className="w-full text-left cursor-pointer"
                    >
                      <GoalCard goal={goal} />
                    </div>
                  ))
                )}
              </div>
            </Card>

            <div className="space-y-3 min-h-0">
              <Card>
                <SectionHeader
                  title="Live Build"
                  subtitle={selectedGoal ? `${selectedGoal.title} · ${checkpointLabel(selectedGoal.checkpointState)}` : 'No activity yet'}
                />
                {selectedGoal ? (
                  selectedGoal.previewUrl ? (
                    <iframe
                      title={`Preview ${selectedGoal.id}`}
                      src={selectedGoal.previewUrl}
                      className="w-full h-[280px] rounded-md border border-[var(--border)] bg-white"
                    />
                  ) : (
                    <EmptyState
                      title="No activity yet"
                      description="Create or select a goal to preview a build blueprint."
                      actionLabel="Create Goal"
                      onAction={openGoalComposer}
                    />
                  )
                ) : (
                  <EmptyState
                    title="No activity yet"
                    description="Create or select a goal to preview a build blueprint."
                    actionLabel="Create Goal"
                    onAction={openGoalComposer}
                  />
                )}
              </Card>

              <div className="min-h-[320px]">
                <ActivityFeed />
              </div>
            </div>
          </div>
        ),
      },
    ],
    approvals: [
      {
        key: 'ArtifactPreview',
        renderModule: () => (
          <div className="space-y-3">
            <Card>
              <SectionHeader title="Approvals" subtitle="Founder checkpoint queue" />
              <div className="space-y-2">
                {pendingTasks.length === 0 ? (
                  <EmptyState
                    title="No activity yet"
                    description="Create or select a goal to preview a build blueprint."
                    actionLabel="Create Goal"
                    onAction={openGoalComposer}
                  />
                ) : (
                  pendingTasks.map((task) => <HumanTaskCard key={task.id} task={task} />)
                )}
              </div>
            </Card>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              <Card>
                <SectionHeader title="Build Comments" subtitle="Queue notes for the next checkpoint" />
                <textarea
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  placeholder="Add a note while build runs; it queues for next checkpoint."
                  className="w-full bg-transparent text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] resize-none outline-none text-xs min-h-[84px]"
                />
                <PrimaryButton onClick={submitComment} disabled={!selectedGoal || !commentDraft.trim()} className="mt-2">
                  Queue Comment
                </PrimaryButton>
              </Card>

              <Card>
                <SectionHeader title="Checkpoint Delta" subtitle="Attach PRD updates for approval" />
                <textarea
                  value={replanDraft}
                  onChange={(e) => setReplanDraft(e.target.value)}
                  placeholder="Describe required PRD changes. Applied at checkpoint only."
                  className="w-full bg-transparent text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] resize-none outline-none text-xs min-h-[84px]"
                />
                <PrimaryButton onClick={submitReplan} disabled={!selectedGoal || !replanDraft.trim()} className="mt-2">
                  Queue Replan
                </PrimaryButton>
              </Card>
            </div>

            <Card>
              <SectionHeader title="Collaboration Controls" subtitle={`${selectedGoalCollaborators.length} collaborators`} />
              {!selectedGoal ? (
                <p className="text-[10px] text-[var(--muted-foreground)]">Select a goal to manage collaborators.</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                    <input
                      value={collaboratorDraft}
                      onChange={(event) => setCollaboratorDraft(event.target.value)}
                      placeholder="invitee user id or email"
                      className="flex-1 min-w-[220px] bg-[var(--background-alt)] border border-[var(--border)] rounded-md px-2 py-1 text-[10px]"
                    />
                    <select
                      value={collaboratorRoleDraft}
                      onChange={(event) => setCollaboratorRoleDraft(event.target.value === 'editor' ? 'editor' : 'viewer')}
                      className="bg-[var(--background-alt)] border border-[var(--border)] rounded-md px-1.5 py-1 text-[10px]"
                    >
                      <option value="viewer">viewer</option>
                      <option value="editor">editor</option>
                    </select>
                    <SecondaryButton onClick={handleAddCollaborator} disabled={!collaboratorDraft.trim()}>
                      Add
                    </SecondaryButton>
                    <PrimaryButton onClick={handleCreateInvite} disabled={!collaboratorDraft.trim()}>
                      Invite
                    </PrimaryButton>
                  </div>
                  <input
                    value={inviteNoteDraft}
                    onChange={(event) => setInviteNoteDraft(event.target.value)}
                    placeholder="invite note (optional)"
                    className="w-full mb-1.5 bg-[var(--background-alt)] border border-[var(--border)] rounded-md px-2 py-1 text-[10px]"
                  />
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
                    <div className="max-h-[140px] overflow-y-auto space-y-1 pr-1">
                      {selectedGoalInvites.length === 0 ? (
                        <p className="text-[10px] text-[var(--muted-foreground)]">No pending/recent invites.</p>
                      ) : (
                        selectedGoalInvites.map((invite) => (
                          <div key={invite.id} className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] px-2 py-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] text-[var(--foreground-soft)] truncate">{invite.inviteeUserId}</span>
                              <span className="mono-face text-[9px] uppercase text-[var(--muted-foreground)]">{invite.status}</span>
                            </div>
                            <div className="flex items-center justify-between gap-1 mt-0.5">
                              <span className="mono-face text-[9px] uppercase text-[var(--muted-foreground)]">{invite.role}</span>
                              <div className="flex items-center gap-1">
                                {invite.status === 'pending' && invite.inviteeUserId === USER_ID ? (
                                  <SecondaryButton onClick={() => handleAcceptInvite(invite.id)} className="text-[9px] px-1.5 py-0.5">
                                    Accept
                                  </SecondaryButton>
                                ) : null}
                                {invite.status === 'pending' ? (
                                  <SecondaryButton onClick={() => handleRevokeInvite(invite.id)} className="text-[9px] px-1.5 py-0.5">
                                    Revoke
                                  </SecondaryButton>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="max-h-[140px] overflow-y-auto space-y-1 pr-1">
                      {selectedGoalCollaborators.length === 0 ? (
                        <p className="text-[10px] text-[var(--muted-foreground)]">No collaborators assigned yet.</p>
                      ) : (
                        selectedGoalCollaborators.map((collaborator) => (
                          <div
                            key={collaborator.id}
                            className="flex items-center justify-between rounded-md border border-[var(--border)] bg-[var(--background-alt)] px-2 py-1"
                          >
                            <span className="text-[10px] text-[var(--foreground-soft)] truncate mr-2">{collaborator.userId}</span>
                            <div className="flex items-center gap-1">
                              <span className="mono-face text-[9px] uppercase text-[var(--muted-foreground)]">{collaborator.role}</span>
                              <SecondaryButton onClick={() => handleRemoveCollaborator(collaborator.userId)} className="text-[9px] px-1.5 py-0.5">
                                Remove
                              </SecondaryButton>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </Card>

            <Card>
              <SectionHeader title="Queued Comments" subtitle="Latest founder notes waiting for checkpoints" />
              <div className="max-h-[180px] overflow-y-auto space-y-1 pr-1">
                {(selectedGoal ? commentsByGoal[selectedGoal.id] || [] : []).slice(-8).map((comment) => (
                  <div key={comment.id} className="text-[10px] border border-[var(--border)] rounded-md p-1.5">
                    <p className="mono-face uppercase text-[var(--muted-foreground)]">{comment.intent}</p>
                    <p className="text-[var(--foreground-soft)]">{comment.message}</p>
                  </div>
                ))}
                {(selectedGoal ? commentsByGoal[selectedGoal.id] || [] : []).length === 0 ? (
                  <p className="text-[10px] text-[var(--muted-foreground)]">No queued comments yet.</p>
                ) : null}
              </div>
            </Card>
          </div>
        ),
      },
    ],
    deliverables: [
      {
        key: 'Deliverables',
        renderModule: () => (
          <Card>
            <SectionHeader
              title="Deliverables"
              subtitle={selectedGoal ? `${selectedGoal.title} · ${selectedGoalDeliverables.length} items` : 'Select a goal to inspect history'}
              actions={
                <div className="flex gap-1">
                  {(['all', 'preview', 'artifact'] as const).map((filter) => (
                    <button
                      key={filter}
                      onClick={() => setDeliverablesFilter(filter)}
                      className={`text-[10px] px-1.5 py-0.5 rounded border ${
                        deliverablesFilter === filter ? 'border-[var(--accent)]' : 'border-[var(--border)]'
                      }`}
                    >
                      {filter}
                    </button>
                  ))}
                </div>
              }
            />
            <div className="max-h-[420px] overflow-y-auto space-y-1 pr-1">
              {deliverablesLoading ? (
                <p className="text-[10px] text-[var(--muted-foreground)]">Loading deliverables...</p>
              ) : selectedGoalDeliverables.length === 0 ? (
                <EmptyState
                  title="No activity yet"
                  description="Create or select a goal to preview a build blueprint."
                  actionLabel="Create Goal"
                  onAction={openGoalComposer}
                />
              ) : (
                selectedGoalDeliverables.map((item, index) => (
                  <a
                    key={item.id}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    tabIndex={focusedDeliverableIndex === index ? 0 : -1}
                    onFocus={() => setFocusedDeliverableIndex(index)}
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowDown') {
                        event.preventDefault();
                        setFocusedDeliverableIndex((prev) => Math.min(prev + 1, selectedGoalDeliverables.length - 1));
                      }
                      if (event.key === 'ArrowUp') {
                        event.preventDefault();
                        setFocusedDeliverableIndex((prev) => Math.max(prev - 1, 0));
                      }
                    }}
                    className={`block text-[10px] border rounded-md p-1.5 hover:border-[var(--accent)] ${
                      focusedDeliverableIndex === index ? 'border-[var(--accent)]' : 'border-[var(--border)]'
                    }`}
                  >
                    <p className="mono-face uppercase text-[var(--muted-foreground)]">{item.type}</p>
                    <p className="text-[var(--foreground)] truncate">{item.filename}</p>
                  </a>
                ))
              )}
            </div>
            {selectedGoal && deliverableCursorByGoal[selectedGoal.id] ? (
              <PrimaryButton onClick={handleLoadMoreDeliverables} className="mt-2">
                Load More
              </PrimaryButton>
            ) : null}
          </Card>
        ),
      },
    ],
    analytics: [
      {
        key: 'Analytics',
        renderModule: () => (
          <Card>
            <SectionHeader
              title="Operational Metrics"
              subtitle={analyticsLoading ? 'Refreshing analytics' : 'Live analytics feed'}
            />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <Metric label="Approvals" value={pendingTasks.length} empty={!metricsHaveActivity} />
              <Metric label="Delivered" value={deliverablesReady} empty={!metricsHaveActivity} />
              <Metric
                label="Cost / Telemetry"
                value={`${formatUsd(selectedGoalCosts?.summary.totalCostUsd || 0)} · ${selectedGoalCosts?.summary.totalTokens || 0} tokens`}
                empty={!metricsHaveActivity}
              />
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 mt-3">
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
                <p className="mono-face text-[10px] uppercase tracking-[0.1em] text-[var(--muted-foreground)] mb-1">
                  Agent Force Productivity
                </p>
                {!selectedGoal ? (
                  <p className="text-[10px] text-[var(--muted-foreground)]">Select a goal to load squad productivity.</p>
                ) : productivityLoading && selectedGoalAgentRows.length === 0 ? (
                  <p className="text-[10px] text-[var(--muted-foreground)]">Loading agent productivity...</p>
                ) : selectedGoalAgentRows.length === 0 ? (
                  <p className="text-[10px] text-[var(--muted-foreground)]">
                    No agent squad metrics yet. Enable agent squad in goal requirements.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-1.5 mb-2">
                      <div className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] px-2 py-1.5">
                        <p className="mono-face text-[9px] text-[var(--muted-foreground)]">Avg score</p>
                        <p className="display-face text-base leading-none">{averageAgentProductivity}%</p>
                      </div>
                      <div className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] px-2 py-1.5">
                        <p className="mono-face text-[9px] text-[var(--muted-foreground)]">Healthy</p>
                        <p className="display-face text-base leading-none">{productiveAgentCount}</p>
                      </div>
                      <div className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] px-2 py-1.5">
                        <p className="mono-face text-[9px] text-[var(--muted-foreground)]">Cycles</p>
                        <p className="display-face text-base leading-none">{selectedGoalIterations.length}</p>
                      </div>
                    </div>

                    <div className="max-h-[180px] overflow-y-auto space-y-1 pr-1">
                      {selectedGoalAgentRows.map((agent) => {
                        const statusTone = PRODUCTIVITY_HEALTHY_STATUSES.has(String(agent.status || '').toLowerCase())
                          ? 'text-[var(--ok)]'
                          : 'text-[var(--warning)]';
                        return (
                          <div key={agent.id} className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] p-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[10px] text-[var(--foreground)]">{toRoleLabel(agent.role)}</p>
                              <span className={`mono-face text-[9px] uppercase ${statusTone}`}>{agent.status}</span>
                            </div>
                            <p className="mono-face text-[9px] text-[var(--muted-foreground)] truncate">{agent.sandboxNamespace}</p>
                            <p className="text-[10px] text-[var(--foreground-soft)] line-clamp-2">{agent.assignedGoal}</p>
                            <div className="mt-1">
                              <div className="h-1 rounded-full bg-[var(--surface)] overflow-hidden">
                                <div
                                  className="h-full bg-[linear-gradient(90deg,#91c9ac_0%,#d9d1be_100%)]"
                                  style={{ width: `${agent.productivityScore}%` }}
                                />
                              </div>
                              <div className="flex items-center justify-between mono-face text-[9px] text-[var(--muted-foreground)] mt-0.5">
                                <span>{agent.completedActions} actions</span>
                                <span>{agent.productivityScore}%</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
                <p className="mono-face text-[10px] uppercase tracking-[0.1em] text-[var(--muted-foreground)] mb-1">Objective Progress</p>
                {!selectedGoal ? (
                  <p className="text-[10px] text-[var(--muted-foreground)]">Select a goal to inspect objective cycles.</p>
                ) : productivityLoading && selectedGoalIterations.length === 0 ? (
                  <p className="text-[10px] text-[var(--muted-foreground)]">Loading objective progress...</p>
                ) : selectedGoalIterations.length === 0 ? (
                  <p className="text-[10px] text-[var(--muted-foreground)]">Objective iterations will appear after autonomous cycles run.</p>
                ) : (
                  <>
                    <div className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] p-1.5 mb-1.5">
                      <div className="flex items-center justify-between">
                        <p className="mono-face text-[9px] text-[var(--muted-foreground)]">
                          Latest cycle #{latestObjectiveIteration?.cycleNumber ?? 'n/a'}
                        </p>
                        <span
                          className={`mono-face text-[9px] uppercase ${
                            latestObjectiveIteration?.reached ? 'text-[var(--ok)]' : 'text-[var(--warning)]'
                          }`}
                        >
                          {latestObjectiveIteration?.reached ? 'Reached' : 'In progress'}
                        </span>
                      </div>
                      <p className="text-[10px] text-[var(--foreground)]">
                        {formatMetricValue(latestObjectiveIteration?.currentValue)} / {formatMetricValue(latestObjectiveIteration?.targetValue)}
                      </p>
                      <div className="h-1 rounded-full bg-[var(--surface)] overflow-hidden mt-1">
                        <div
                          className="h-full bg-[linear-gradient(90deg,#d9d1be_0%,#91c9ac_100%)]"
                          style={{ width: `${latestObjectivePercent}%` }}
                        />
                      </div>
                    </div>

                    <div className="max-h-[120px] overflow-y-auto space-y-1 pr-1">
                      {selectedGoalIterations.slice(0, 8).map((iteration) => {
                        const progress = objectiveProgressPercent(iteration.currentValue, iteration.targetValue);
                        return (
                          <div key={iteration.id} className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] p-1.5">
                            <div className="flex items-center justify-between">
                              <p className="mono-face text-[9px] text-[var(--muted-foreground)]">Cycle {iteration.cycleNumber}</p>
                              <p className="mono-face text-[9px] text-[var(--muted-foreground)]">{progress}%</p>
                            </div>
                            <p className="text-[10px] text-[var(--foreground-soft)]">
                              {formatMetricValue(iteration.currentValue)} / {formatMetricValue(iteration.targetValue)}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>
          </Card>
        ),
      },
      {
        key: 'Funnel',
        renderModule: () => (
          <Card>
            <SectionHeader title="Growth Funnel" subtitle={analyticsLoading ? 'Refreshing' : 'Live'} />
            {analyticsFunnel ? (
              <div className="space-y-1.5">
                <div className="grid grid-cols-3 gap-1.5 mb-1">
                  <div className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] px-2 py-1.5">
                    <p className="mono-face text-[9px] text-[var(--muted-foreground)]">Funnel starts</p>
                    <p className="display-face text-base leading-none">{analyticsFunnel.steps[0]?.count || 0}</p>
                  </div>
                  <div className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] px-2 py-1.5">
                    <p className="mono-face text-[9px] text-[var(--muted-foreground)]">7d retention</p>
                    <p className="display-face text-base leading-none">
                      {Math.round((analyticsRetention?.retentionRatio || 0) * 100)}%
                    </p>
                  </div>
                  <div className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] px-2 py-1.5">
                    <p className="mono-face text-[9px] text-[var(--muted-foreground)]">Error events</p>
                    <p className="display-face text-base leading-none">{analyticsErrors?.total || 0}</p>
                  </div>
                </div>
                <div className="max-h-[280px] overflow-y-auto space-y-1 pr-1">
                  {analyticsFunnel.steps.map((step) => (
                    <div
                      key={step.name}
                      className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] px-2 py-1 flex items-center justify-between"
                    >
                      <span className="text-[10px] text-[var(--foreground-soft)]">{step.name.replaceAll('_', ' ')}</span>
                      <span className="mono-face text-[10px] text-[var(--foreground)]">{step.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyState
                title="No activity yet"
                description="Create or select a goal to preview a build blueprint."
                actionLabel="Create Goal"
                onAction={openGoalComposer}
              />
            )}
          </Card>
        ),
      },
    ],
    settings: [
      {
        key: 'RuntimePolicy',
        renderModule: () => (
          <Card>
            <SectionHeader title="Runtime Policy" subtitle="Pre-execution runtime controls" />
            <p className="text-[10px] text-[var(--foreground-soft)]">
              {sandboxState.namespace || 'No sandbox namespace'} · status: {sandboxState.status || 'unknown'} · orphans:{' '}
              {sandboxState.orphanPreviewCount}
            </p>
            <p className="text-[10px] text-[var(--muted-foreground)] mt-1">
              {runtimeLoading ? 'Refreshing runtime health...' : `${Object.keys(selectedGoalRuntime).length} runtime instances loaded`}
            </p>
            <div className="flex flex-wrap gap-1.5 mt-2">
              <SecondaryButton onClick={handleReconcileSandbox}>Reconcile</SecondaryButton>
              <SecondaryButton onClick={handleTeardownSandbox} disabled={!sandboxState.sandboxId}>
                Teardown
              </SecondaryButton>
              <PrimaryButton onClick={handleEnforceRuntimePolicy} disabled={!selectedGoal || selectedGoalAgentRows.length === 0}>
                Enforce Runtime
              </PrimaryButton>
            </div>
          </Card>
        ),
      },
      {
        key: 'Coordinator',
        renderModule: () => (
          <Card>
            <SectionHeader title="Settings" subtitle="Sensitive Configuration" />
            <details
              open={settingsOpen}
              onToggle={(event) => setSettingsOpen((event.currentTarget as HTMLDetailsElement).open)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2"
            >
              <summary className="mono-face text-[10px] uppercase tracking-[0.08em] text-[var(--muted-foreground)] cursor-pointer">
                Sensitive Configuration
              </summary>
              <div className="space-y-2 mt-2">
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
                  <p className="mono-face text-[10px] text-[var(--muted-foreground)] mb-2">API key setup (account-level)</p>
                  <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1">
                    {PROVIDERS.map((provider) => {
                      const configured = Boolean(secretStatus[provider]);
                      return (
                        <div key={provider} className="flex items-center gap-1.5">
                          <input
                            type="password"
                            value={secretsByProvider[provider] || ''}
                            onChange={(e) =>
                              setSecretsByProvider((prev) => ({
                                ...prev,
                                [provider]: e.target.value,
                              }))
                            }
                            placeholder={`${provider} key ${configured ? '(configured)' : '(missing)'}`}
                            className="flex-1 bg-[var(--background-alt)] border border-[var(--border)] rounded-md px-2 py-1 text-[10px]"
                          />
                          <SecondaryButton onClick={() => saveSecret(provider)}>Save</SecondaryButton>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
                  <p className="mono-face text-[10px] uppercase tracking-[0.1em] text-[var(--muted-foreground)]">Coordinator + DAG</p>
                  {!selectedGoal ? (
                    <p className="text-[10px] text-[var(--muted-foreground)]">Select a goal to inspect coordinator state.</p>
                  ) : governanceLoading ? (
                    <p className="text-[10px] text-[var(--muted-foreground)]">Loading coordinator and DAG data...</p>
                  ) : (
                    <>
                      <p className="text-[10px] text-[var(--foreground-soft)]">
                        Status: {selectedGoalCoordinator?.status || 'unknown'} · Graph nodes: {selectedGoalGraph?.nodes.length || 0} · Capability nodes:{' '}
                        {selectedGoalCapability?.nodes.length || 0}
                      </p>
                      <p className="text-[10px] text-[var(--foreground)] line-clamp-2 mt-1">
                        {selectedGoalGraph?.graph?.strategySummary || 'No decomposition graph available yet.'}
                      </p>
                      <p className="text-[10px] text-[var(--muted-foreground)] mt-1">
                        Capability graph v{selectedGoalCapability?.graph?.version || 0} · Quality gates:{' '}
                        {selectedGoalQuality?.status || 'pending'} ({selectedGoalQuality?.passed || 0}/{selectedGoalQuality?.count || 0})
                      </p>
                      <div className="flex flex-wrap items-center gap-1 mt-1.5">
                        <SecondaryButton onClick={handleSeedMemory} disabled={!selectedGoal || selectedGoalAgentRows.length === 0}>
                          Seed Memory
                        </SecondaryButton>
                        <SecondaryButton onClick={handleSendCoordinatorMessage} disabled={!selectedGoal || selectedGoalAgentRows.length === 0}>
                          Ping Coordinator
                        </SecondaryButton>
                        <SecondaryButton onClick={handleGenerateGraph} disabled={!selectedGoal}>
                          Generate DAG
                        </SecondaryButton>
                        <PrimaryButton onClick={handleCompileCapability} disabled={!selectedGoal}>
                          Compile Capability
                        </PrimaryButton>
                        <SecondaryButton
                          onClick={handleRetryCapability}
                          disabled={!selectedGoal || (selectedGoalCapability?.nodes.length || 0) === 0}
                        >
                          Retry Node
                        </SecondaryButton>
                      </div>
                    </>
                  )}
                </div>

                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
                  <p className="mono-face text-[10px] uppercase tracking-[0.1em] text-[var(--muted-foreground)]">Cost Telemetry</p>
                  {!selectedGoal ? (
                    <p className="text-[10px] text-[var(--muted-foreground)]">Select a goal to inspect cost telemetry.</p>
                  ) : (
                    <>
                      <p className="text-[10px] text-[var(--foreground-soft)]">
                        {selectedGoalCosts?.summary.totalTokens || 0} tokens · {formatUsd(selectedGoalCosts?.summary.totalCostUsd || 0)}
                      </p>
                      <div className="max-h-[90px] overflow-y-auto space-y-1 pr-1 mt-1">
                        {(selectedGoalCosts?.events || []).slice(0, 5).map((event) => (
                          <div key={event.id} className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] p-1.5">
                            <div className="flex items-center justify-between">
                              <p className="mono-face text-[9px] text-[var(--muted-foreground)]">
                                Step {event.stepNumber || 0} · {event.agentRole || 'unknown'}
                              </p>
                              <p className="mono-face text-[9px] text-[var(--muted-foreground)]">{formatUsd((event.costCents || 0) / 100)}</p>
                            </div>
                            <p className="text-[10px] text-[var(--foreground-soft)]">{event.action || 'action'}</p>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
                  <p className="mono-face text-[10px] text-[var(--muted-foreground)] mb-1">Memory + message bus</p>
                  {!selectedGoal ? (
                    <p className="text-[10px] text-[var(--muted-foreground)]">Select a goal to inspect agent memory and messages.</p>
                  ) : (
                    <>
                      <p className="text-[10px] text-[var(--foreground-soft)]">
                        {selectedGoalMemory.length} memory entries · {selectedGoalMessages.length} messages
                      </p>
                      <div className="max-h-[90px] overflow-y-auto space-y-1 pr-1 mt-1">
                        {selectedGoalMemory.slice(0, 3).map((entry) => (
                          <div key={entry.id} className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] p-1.5">
                            <p className="mono-face text-[9px] text-[var(--muted-foreground)]">
                              {toRoleLabel(entry.agentId)} · {entry.key}
                            </p>
                            <p className="text-[10px] text-[var(--foreground-soft)] line-clamp-2">{JSON.stringify(entry.value)}</p>
                          </div>
                        ))}
                        {selectedGoalMessages.slice(0, 2).map((message) => (
                          <div key={message.id} className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] p-1.5">
                            <p className="mono-face text-[9px] text-[var(--muted-foreground)]">
                              {message.fromAgentId} → {message.toAgentId}
                            </p>
                            <p className="text-[10px] text-[var(--foreground-soft)] line-clamp-2">{JSON.stringify(message.payload)}</p>
                          </div>
                        ))}
                        {selectedGoalMemory.length === 0 && selectedGoalMessages.length === 0 ? (
                          <p className="text-[10px] text-[var(--muted-foreground)]">No memory/messages recorded yet.</p>
                        ) : null}
                      </div>
                    </>
                  )}
                </div>

                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
                  <p className="mono-face text-[10px] text-[var(--muted-foreground)] mb-1">Secrets audit log</p>
                  <div className="max-h-[90px] overflow-y-auto space-y-1 pr-1">
                    {secretAuditEvents.length === 0 ? (
                      <p className="text-[10px] text-[var(--muted-foreground)]">No secret audit events yet.</p>
                    ) : (
                      secretAuditEvents.slice(0, 6).map((event) => (
                        <div key={event.id} className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] p-1.5">
                          <div className="flex items-center justify-between">
                            <p className="mono-face text-[9px] uppercase text-[var(--muted-foreground)]">{event.provider}</p>
                            <p className="mono-face text-[9px] text-[var(--muted-foreground)]">{event.action}</p>
                          </div>
                          <p className="text-[10px] text-[var(--foreground-soft)]">{new Date(event.createdAt).toLocaleString()}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </details>
          </Card>
        ),
      },
    ],
  };

  const activeWorkspaceModules = workspaceModules[workspaceTab];
  const activeWorkspaceHasVisible = hasVisibleModules(activeWorkspaceModules);
  const composerHasVisible = hasVisibleModules(composerModules);
  const timelineHasVisible = hasVisibleModules(timelineModules);

  return (
    <PageShell>
      {CLERK_AUTH_ENABLED ? <ClerkTokenBridge /> : null}
      <div className="h-full panel-strong p-3 md:p-4 flex flex-col overflow-hidden">
        <header className="pb-4 border-b border-[var(--border)]">
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
            <div>
              <p className="mono-face text-[10px] tracking-[0.2em] text-[var(--muted-foreground)] uppercase">AgentBox</p>
              <h1 className="display-face text-3xl md:text-4xl leading-none">Ship outcomes, not prompts.</h1>
              <p className="text-xs md:text-sm text-[var(--foreground-soft)] mt-1">
                System Status: {isConnected ? 'Connected' : 'Disconnected'} · Active goals: {activeGoals.length}
              </p>
              <p className="text-xs text-[var(--foreground-soft)] mt-1">Preview first, launch when ready</p>
              <p className="text-xs text-[var(--ok)] mt-0.5">0 token burn before launch</p>
              <div className="mt-2">
                <Link
                  href="/landing"
                  className="inline-flex items-center rounded-full border border-[var(--border)] px-2.5 py-1 text-[10px] text-[var(--foreground-soft)] transition-colors hover:text-[var(--foreground)]"
                >
                  Open public landing flow
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full lg:w-[520px]">
              <Metric label="Approvals" value={pendingTasks.length} empty={!metricsHaveActivity} />
              <Metric label="Delivered" value={deliverablesReady} empty={!metricsHaveActivity} />
              <Metric
                label="Cost / Telemetry"
                value={`${formatUsd(selectedGoalCosts?.summary.totalCostUsd || 0)} · ${selectedGoalCosts?.summary.totalTokens || 0} tokens`}
                empty={!metricsHaveActivity}
              />
            </div>
          </div>
        </header>

        {initialLoadError ? (
          <div className="mt-3 rounded-md border border-[var(--warn)]/45 bg-[rgba(250,204,21,0.08)] p-2">
            <p className="text-xs text-[var(--warn)]">{initialLoadError}</p>
            {CLERK_AUTH_ENABLED ? (
              <p className="text-[11px] text-[var(--foreground-soft)] mt-1">Use the top-right Sign in button, then refresh this page.</p>
            ) : null}
          </div>
        ) : null}

        <div className="pt-3 grid grid-cols-1 xl:grid-cols-[minmax(0,1.05fr)_minmax(300px,0.95fr)] gap-3">
          <section className="space-y-3">
            {composerHasVisible ? (
              <ModuleRenderer phase={founderPhase} modules={composerModules} />
            ) : (
              <Card>
                <EmptyState
                  title="No activity yet"
                  description="Create or select a goal to preview a build blueprint."
                  actionLabel="Create Goal"
                  onAction={openGoalComposer}
                />
              </Card>
            )}
          </section>

          <section className="space-y-3">
            <Card>
              <SectionHeader
                title="Founder Loop Status"
                subtitle={`Phase: ${founderPhase.replace('_', ' ').toLowerCase()}`}
              />
              <p className="mono-face text-[10px] uppercase tracking-[0.08em] text-[var(--muted-foreground)] mb-2">
                {selectedGoal ? checkpointLabel(selectedGoal.checkpointState) : 'No activity yet'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: 'Preview', activeAt: 1 },
                  { label: 'Execute', activeAt: 3 },
                  { label: 'Decide', activeAt: 4 },
                  { label: 'Deliver', activeAt: 5 },
                ].map((step) => {
                  const isActive = currentPhaseIndex === step.activeAt;
                  const isDone = currentPhaseIndex > step.activeAt;
                  return (
                    <div
                      key={step.label}
                      className={`rounded-lg border px-3 py-2 ${
                        isActive
                          ? 'border-[var(--accent)] bg-[var(--surface-strong)]'
                          : isDone
                            ? 'border-[var(--ok)]/40 bg-[rgba(145,201,172,0.1)]'
                            : 'border-[var(--border)] bg-[var(--surface)]'
                      }`}
                    >
                      <p className="mono-face text-[10px] uppercase tracking-[0.08em] text-[var(--muted-foreground)]">{step.label}</p>
                      <p className="text-xs text-[var(--foreground)] mt-1">
                        {isDone ? 'Complete' : isActive ? 'Active' : 'Queued'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </Card>

            {timelineHasVisible ? (
              <ModuleRenderer phase={founderPhase} modules={timelineModules} />
            ) : (
              <Card>
                <SectionHeader title="Current Phase Timeline" subtitle="Intent -> Blueprint -> Execution -> Approval -> Delivery" />
                <p className="text-xs text-[var(--muted-foreground)]">Timeline unlocks when blueprint review starts.</p>
              </Card>
            )}
          </section>
        </div>

        <div className="pt-3 min-h-0 flex-1">
          <Card className="h-full overflow-hidden">
            <SectionHeader title="Workspace" subtitle="Build Output / Approvals / Deliverables / Analytics / Settings" />
            <Tabs tabs={WORKSPACE_TABS} value={workspaceTab} onChange={(next) => setWorkspaceTab(next as WorkspaceTab)} />

            <div className="mt-3 h-[calc(100%-88px)] overflow-y-auto pr-1 space-y-3">
              {activeWorkspaceHasVisible ? (
                <ModuleRenderer phase={founderPhase} modules={activeWorkspaceModules} />
              ) : (
                <EmptyState
                  title="No activity yet"
                  description="Create or select a goal to preview a build blueprint."
                  actionLabel="Create Goal"
                  onAction={openGoalComposer}
                />
              )}
            </div>
          </Card>
        </div>
      </div>
    </PageShell>
  );
}
