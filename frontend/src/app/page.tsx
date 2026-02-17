'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useStore } from '@/store';
import {
  API_BASE,
  USER_ID,
  acceptOutcome,
  addTaskCollaborator,
  applyRecommendation,
  approveFoundationPack,
  buildMobileProject,
  createMobileProject,
  createTaskMessage,
  createGoalComment,
  decomposeTaskGraph,
  getBillingCredits,
  getBillingLedger,
  getFoundationPack,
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
  listTaskMemory,
  listTaskMessages,
  listTaskObjectiveIterations,
  removeTaskCollaborator,
  replanGoal,
  reconcileSandbox,
  streamGoal,
  teardownSandbox,
  trackAnalytics,
  upsertTaskMemory,
  upsertSecret,
  reviseFoundationPack,
  type CoordinatorEvent,
  type CoachRecommendation,
  type FoundationPack,
  type MobileProject,
  type MobileProjectBuild,
  type OutcomeCreditLedgerEvent,
  type BillingCreditsSnapshot,
  type SecretAuditEvent,
  type SecretStatusItem,
  type TaskCollaborator,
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

const ACTIVE_STATUSES = new Set(['planning', 'building', 'deploying', 'growing', 'operating']);
const PROVIDERS: SecretProfileStatus['provider'][] = ['anthropic', 'openai', 'github', 'stripe', 'resend'];
const PRODUCTIVITY_HEALTHY_STATUSES = new Set(['running', 'active', 'ready', 'completed']);
const EMPTY_TASK_AGENTS: TaskAgent[] = [];
const EMPTY_OBJECTIVE_ITERATIONS: TaskObjectiveIteration[] = [];
const CLERK_AUTH_ENABLED = process.env.NEXT_PUBLIC_ENABLE_CLERK_AUTH === 'true';
export const runtime = 'edge';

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

export default function CommandCenter() {
  const [isHydrating, setIsHydrating] = useState(true);
  const [selectedGoalId, setSelectedGoalId] = useState<string>('');
  const [commentDraft, setCommentDraft] = useState('');
  const [replanDraft, setReplanDraft] = useState('');
  const [commentsByGoal, setCommentsByGoal] = useState<Record<string, BuildComment[]>>({});
  const [secretsByProvider, setSecretsByProvider] = useState<Record<string, string>>({});
  const [secretStatus, setSecretStatus] = useState<Record<string, SecretStatusItem>>({});
  const [deliverablesByGoal, setDeliverablesByGoal] = useState<Record<string, DeliverableItem[]>>({});
  const [deliverablesFilter, setDeliverablesFilter] = useState<'all' | 'preview' | 'artifact'>('all');
  const [deliverablesLoading, setDeliverablesLoading] = useState(false);
  const [sandboxState, setSandboxState] = useState<SandboxLifecycleState>({ orphanPreviewCount: 0 });
  const [agentsByGoal, setAgentsByGoal] = useState<Record<string, TaskAgent[]>>({});
  const [objectiveIterationsByGoal, setObjectiveIterationsByGoal] = useState<Record<string, TaskObjectiveIteration[]>>({});
  const [productivityLoadingByGoal, setProductivityLoadingByGoal] = useState<Record<string, boolean>>({});
  const [collaboratorsByGoal, setCollaboratorsByGoal] = useState<Record<string, TaskCollaborator[]>>({});
  const [collaboratorDraft, setCollaboratorDraft] = useState('');
  const [collaboratorRoleDraft, setCollaboratorRoleDraft] = useState<'viewer' | 'editor'>('viewer');
  const [coordinatorByGoal, setCoordinatorByGoal] = useState<Record<string, TaskCoordinatorSnapshot>>({});
  const [costByGoal, setCostByGoal] = useState<Record<string, { summary: TaskCostSummary; events: TaskCostEvent[] }>>({});
  const [graphByGoal, setGraphByGoal] = useState<Record<string, { graph: TaskGraph | null; nodes: TaskGraphNode[] }>>({});
  const [memoryByGoal, setMemoryByGoal] = useState<Record<string, TaskMemoryEntry[]>>({});
  const [messagesByGoal, setMessagesByGoal] = useState<Record<string, TaskMessage[]>>({});
  const [secretAuditEvents, setSecretAuditEvents] = useState<SecretAuditEvent[]>([]);
  const [governanceLoadingByGoal, setGovernanceLoadingByGoal] = useState<Record<string, boolean>>({});
  const [foundationByGoal, setFoundationByGoal] = useState<Record<string, FoundationPack | null>>({});
  const [foundationRevisionDraft, setFoundationRevisionDraft] = useState('');
  const [recommendationsByGoal, setRecommendationsByGoal] = useState<Record<string, CoachRecommendation[]>>({});
  const [billingCredits, setBillingCredits] = useState<BillingCreditsSnapshot | null>(null);
  const [billingLedger, setBillingLedger] = useState<OutcomeCreditLedgerEvent[]>([]);
  const [mobileByGoal, setMobileByGoal] = useState<Record<string, { project: MobileProject; latestBuild: MobileProjectBuild | null }>>({});
  const [mobileProjectNameDraft, setMobileProjectNameDraft] = useState('Template-seeded app');

  const goals = useStore((s) => s.goals);
  const humanTasks = useStore((s) => s.humanTasks);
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
        const { deliverables } = await listGoalDeliverables(goalId, {
          type: filter === 'all' ? undefined : filter,
          limit: 40,
        });
        setDeliverablesByGoal((prev) => ({ ...prev, [goalId]: deliverables }));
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
        coordinatorResponse,
        costResponse,
        graphResponse,
        memoryResponse,
        messageResponse,
      ] = await Promise.all([
        listTaskCollaborators(goalId),
        getTaskCoordinator(goalId),
        getTaskCosts(goalId),
        getTaskGraph(goalId),
        listTaskMemory(goalId, { limit: 30 }),
        listTaskMessages(goalId, { limit: 30 }),
      ]);
      setCollaboratorsByGoal((prev) => ({ ...prev, [goalId]: collaboratorResponse.collaborators }));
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

  const refreshFoundation = useCallback(async (goalId: string) => {
    try {
      const response = await getFoundationPack(goalId);
      setFoundationByGoal((prev) => ({ ...prev, [goalId]: response.foundationPack }));
      if (response.foundationPack) {
        updateGoal(goalId, {
          foundationPackId: response.foundationPack.id,
          foundationStatus: response.foundationPack.status,
        });
      }
    } catch {
      // best effort refresh
    }
  }, [updateGoal]);

  const refreshRecommendations = useCallback(async (goalId: string) => {
    try {
      const response = await listRecommendations(goalId);
      setRecommendationsByGoal((prev) => ({ ...prev, [goalId]: response.recommendations }));
      const acceptRecommendation = response.recommendations.find((item) => item.actionType === 'accept_outcome');
      const payloadOutcomeId =
        (acceptRecommendation?.payload && typeof acceptRecommendation.payload.outcomeId === 'string'
          ? String(acceptRecommendation.payload.outcomeId)
          : null) || null;
      if (payloadOutcomeId) {
        updateGoal(goalId, { outcomeId: payloadOutcomeId });
      }
    } catch {
      // best effort refresh
    }
  }, [updateGoal]);

  const refreshBilling = useCallback(async () => {
    try {
      const [credits, ledger] = await Promise.all([getBillingCredits(), getBillingLedger(80)]);
      setBillingCredits(credits);
      setBillingLedger(ledger.ledger);
    } catch {
      // best effort refresh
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

        onFoundationState: (data) => {
          if (typeof data.foundationStatus === 'string') {
            updateGoal(goalId, {
              foundationStatus: data.foundationStatus as Goal['foundationStatus'],
              foundationPackId: typeof data.foundationPackId === 'string' ? data.foundationPackId : undefined,
              checkpointState: data.blocked ? 'awaiting_input' : undefined,
              updatedAt: new Date().toISOString(),
            });
          }
          addActivity({
            id: `act_${Date.now()}_foundation`,
            goalId,
            goalTitle,
            type: data.blocked ? 'warning' : 'success',
            milestoneType: 'define',
            message: data.message || `Foundation state: ${data.foundationStatus || 'unknown'}`,
            timestamp: new Date().toISOString(),
          });
          void refreshFoundation(goalId);
          void refreshRecommendations(goalId);
        },

        onCoachRecommendation: (data) => {
          addActivity({
            id: `act_${Date.now()}_coach`,
            goalId,
            goalTitle,
            type: 'info',
            milestoneType: 'plan',
            message: data.message || data.title || 'Recommendation available',
            detail: data.expectedImpact || data.rationale || undefined,
            timestamp: new Date().toISOString(),
          });
          void refreshRecommendations(goalId);
        },

        onMomentumNudge: (data) => {
          addActivity({
            id: `act_${Date.now()}_nudge`,
            goalId,
            goalTitle,
            type: 'warning',
            milestoneType: 'system',
            message: data.message || 'Momentum nudge received',
            detail: data.recommendationType || data.recommendedActionType || undefined,
            timestamp: new Date().toISOString(),
          });
        },

        onOutcomeChargePreview: (data) => {
          addActivity({
            id: `act_${Date.now()}_charge_preview`,
            goalId,
            goalTitle,
            type: 'info',
            milestoneType: 'deliver',
            message: data.message || 'Outcome charge preview ready',
            detail: `${data.creditsDelta || -1} credit`,
            timestamp: new Date().toISOString(),
          });
        },

        onOutcomeCharged: (data) => {
          addActivity({
            id: `act_${Date.now()}_charged`,
            goalId,
            goalTitle,
            type: 'success',
            milestoneType: 'deliver',
            message: data.message || 'Outcome charge applied',
            detail: `${data.creditsDelta || -1} credit`,
            timestamp: new Date().toISOString(),
          });
          void refreshBilling();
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
          void refreshProductivity(goalId);
          void refreshGovernance(goalId);
          void refreshRecommendations(goalId);
          void refreshFoundation(goalId);
          void refreshBilling();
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
    [
      updateGoal,
      addActivity,
      upsertHumanTask,
      syncConnectedState,
      refreshComments,
      scheduleProductivityRefresh,
      refreshProductivity,
      refreshGovernance,
      refreshFoundation,
      refreshRecommendations,
      refreshBilling,
    ]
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
        const [{ tasks }, humanTaskResponse, secretResponse, secretAuditResponse, billingCreditsResponse, billingLedgerResponse] = await Promise.all([
          listGoals(100),
          listHumanTasks(),
          getSecretStatus(),
          getSecretAuditEvents(20),
          getBillingCredits(),
          getBillingLedger(80),
        ]);
        if (cancelled) return;

        const mappedGoals = tasks.map(mapTaskToGoal);
        setGoals(mappedGoals);
        setHumanTasks(humanTaskResponse.humanTasks);

        const statusMap: Record<string, SecretStatusItem> = {};
        for (const entry of secretResponse.secrets) statusMap[entry.provider] = entry;
        setSecretStatus(statusMap);
        setSecretAuditEvents(secretAuditResponse.events);
        setBillingCredits(billingCreditsResponse);
        setBillingLedger(billingLedgerResponse.ledger);

        if (mappedGoals[0]) {
          setSelectedGoalId(mappedGoals[0].id);
          refreshComments(mappedGoals[0].id);
          refreshDeliverables(mappedGoals[0].id);
          refreshProductivity(mappedGoals[0].id);
          refreshGovernance(mappedGoals[0].id);
          refreshFoundation(mappedGoals[0].id);
          refreshRecommendations(mappedGoals[0].id);
        }

        mappedGoals
          .filter((g) => ACTIVE_STATUSES.has(g.status))
          .forEach((g) => {
            attachStream(g.id);
          });
      } catch (error) {
        addActivity({
          id: `act_${Date.now()}_hydrate_err`,
          type: 'error',
          milestoneType: 'system',
          message: `Failed to load initial state: ${error instanceof Error ? error.message : 'Unknown error'}`,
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
  }, [
    setGoals,
    setHumanTasks,
    attachStream,
    addActivity,
    refreshComments,
    refreshDeliverables,
    refreshProductivity,
    refreshGovernance,
    refreshFoundation,
    refreshRecommendations,
  ]);

  useEffect(() => {
    if (selectedGoal?.id) {
      refreshComments(selectedGoal.id);
      refreshDeliverables(selectedGoal.id, deliverablesFilter);
      refreshProductivity(selectedGoal.id);
      refreshGovernance(selectedGoal.id);
      refreshFoundation(selectedGoal.id);
      refreshRecommendations(selectedGoal.id);
    }
  }, [
    selectedGoal?.id,
    refreshComments,
    refreshDeliverables,
    deliverablesFilter,
    refreshProductivity,
    refreshGovernance,
    refreshFoundation,
    refreshRecommendations,
  ]);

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
      refreshComments(goalId);
      refreshDeliverables(goalId, deliverablesFilter);
      refreshProductivity(goalId);
      refreshGovernance(goalId);
      refreshFoundation(goalId);
      refreshRecommendations(goalId);
    },
    [
      attachStream,
      refreshComments,
      refreshDeliverables,
      deliverablesFilter,
      refreshProductivity,
      refreshGovernance,
      refreshFoundation,
      refreshRecommendations,
    ]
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

  const handleApproveFoundation = useCallback(async () => {
    if (!selectedGoal) return;
    const response = await approveFoundationPack(selectedGoal.id);
    setFoundationByGoal((prev) => ({ ...prev, [selectedGoal.id]: response.foundationPack }));
    updateGoal(selectedGoal.id, {
      foundationStatus: response.foundationPack.status,
      foundationPackId: response.foundationPack.id,
      checkpointState: 'running',
      updatedAt: new Date().toISOString(),
    });
    await trackAnalytics([{ name: 'foundation_approved', properties: { goalId: selectedGoal.id } }]).catch(() => {});
    await refreshRecommendations(selectedGoal.id);
  }, [selectedGoal, updateGoal, refreshRecommendations]);

  const handleRequestFoundationRevisions = useCallback(async () => {
    if (!selectedGoal || !foundationRevisionDraft.trim()) return;
    const response = await reviseFoundationPack(selectedGoal.id, {
      note: foundationRevisionDraft.trim(),
      executionStrategySummary: foundationRevisionDraft.trim(),
      status: 'needs_review',
    });
    setFoundationByGoal((prev) => ({ ...prev, [selectedGoal.id]: response.foundationPack }));
    updateGoal(selectedGoal.id, {
      foundationStatus: response.foundationPack.status,
      foundationPackId: response.foundationPack.id,
      checkpointState: 'awaiting_input',
      updatedAt: new Date().toISOString(),
    });
    setFoundationRevisionDraft('');
    await trackAnalytics([{ name: 'foundation_revision_requested', properties: { goalId: selectedGoal.id } }]).catch(() => {});
    await refreshRecommendations(selectedGoal.id);
  }, [selectedGoal, foundationRevisionDraft, updateGoal, refreshRecommendations]);

  const handleApplyRecommendation = useCallback(async (recommendationId: string) => {
    const response = await applyRecommendation(recommendationId);
    await trackAnalytics([{ name: 'recommendation_applied', properties: { recommendationId } }]).catch(() => {});
    if (response.taskId) {
      await Promise.all([
        refreshRecommendations(response.taskId),
        refreshFoundation(response.taskId),
        refreshBilling(),
      ]);
    }
  }, [refreshRecommendations, refreshFoundation, refreshBilling]);

  const handleAcceptSelectedOutcome = useCallback(async () => {
    if (!selectedGoal?.outcomeId) return;
    const response = await acceptOutcome(selectedGoal.outcomeId);
    updateGoal(selectedGoal.id, {
      outcomeStatus: response.idempotent ? selectedGoal.outcomeStatus || 'accepted' : 'accepted',
      updatedAt: new Date().toISOString(),
    });
    await trackAnalytics([{ name: 'outcome_accepted', properties: { goalId: selectedGoal.id, outcomeId: response.outcomeId } }]).catch(() => {});
    await refreshBilling();
    await refreshRecommendations(selectedGoal.id);
  }, [selectedGoal, updateGoal, refreshBilling, refreshRecommendations]);

  const handleCreateMobileProject = useCallback(async () => {
    if (!selectedGoal) return;
    const created = await createMobileProject({
      taskId: selectedGoal.id,
      name: mobileProjectNameDraft.trim() || 'Template-seeded app',
      templateSlug: 'starter',
    });
    setMobileByGoal((prev) => ({
      ...prev,
      [selectedGoal.id]: {
        project: created.project,
        latestBuild: null,
      },
    }));
    await trackAnalytics([{ name: 'mobile_project_created', properties: { goalId: selectedGoal.id } }]).catch(() => {});
  }, [selectedGoal, mobileProjectNameDraft]);

  const handleBuildMobileProject = useCallback(async () => {
    if (!selectedGoal) return;
    const mobile = mobileByGoal[selectedGoal.id];
    if (!mobile?.project?.id) return;
    const built = await buildMobileProject(mobile.project.id);
    setMobileByGoal((prev) => ({
      ...prev,
      [selectedGoal.id]: {
        project: { ...mobile.project, status: built.build.status, updatedAt: new Date().toISOString() },
        latestBuild: built.build,
      },
    }));
    await trackAnalytics([{ name: 'mobile_project_built', properties: { goalId: selectedGoal.id } }]).catch(() => {});
  }, [selectedGoal, mobileByGoal]);

  return (
    <div className="h-screen overflow-hidden p-3 md:p-4">
      {CLERK_AUTH_ENABLED ? <ClerkTokenBridge /> : null}
      <div className="h-full panel-strong p-3 md:p-4 flex flex-col overflow-hidden">
        <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 pb-4 border-b border-[var(--border)]">
          <div>
            <p className="mono-face text-[10px] tracking-[0.2em] text-[var(--muted-foreground)] uppercase">AgentBox</p>
            <h1 className="display-face text-3xl md:text-4xl leading-none">See your first accepted outcome.</h1>
            <p className="text-xs md:text-sm text-[var(--foreground-soft)] mt-1">
              AI prepares the foundation, you approve, execution starts with clear next actions.
            </p>
            <div className="mt-2">
              <Link
                href="/landing"
                className="inline-flex items-center rounded-full border border-[var(--border)] px-2.5 py-1 text-[10px] text-[var(--foreground-soft)] transition-colors hover:text-[var(--foreground)]"
              >
                Open public landing flow
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 w-full md:w-[420px]">
            <div className="panel p-2">
              <p className="mono-face text-[10px] text-[var(--muted-foreground)]">Active</p>
              <p className="display-face text-xl">{activeGoals.length}</p>
            </div>
            <div className="panel p-2">
              <p className="mono-face text-[10px] text-[var(--muted-foreground)]">Approvals</p>
              <p className="display-face text-xl">{pendingTasks.length}</p>
            </div>
            <div className="panel p-2">
              <p className="mono-face text-[10px] text-[var(--muted-foreground)]">Delivered</p>
              <p className="display-face text-xl">{deliverablesReady}</p>
            </div>
          </div>
        </header>

        <div className="flex-1 grid grid-cols-1 xl:grid-cols-[340px_1fr_380px] gap-3 pt-3 min-h-0">
          <section className="flex flex-col gap-3 min-h-0">
            <GoalInput onGoalCreated={handleGoalCreated} />
            <div className="panel p-3 flex-1 min-h-0 overflow-hidden">
              <div className="flex items-center justify-between mb-2">
                <h2 className="display-face text-lg">Deliverables</h2>
                <span className="mono-face text-[10px] text-[var(--muted-foreground)]">{goals.length} total</span>
              </div>
              <div className="space-y-2 overflow-y-auto h-full pr-1">
                {isHydrating ? (
                  <div className="h-36 flex items-center justify-center text-[var(--muted-foreground)]">
                    <p className="mono-face text-xs">Loading founder workspace...</p>
                  </div>
                ) : goals.length === 0 ? (
                  <div className="h-36 flex items-center justify-center text-center">
                    <div>
                      <p className="display-face text-lg">Nothing shipping yet</p>
                      <p className="text-xs text-[var(--muted-foreground)]">
                        Describe your first goal, approve the foundation pack, then start execution.
                      </p>
                    </div>
                  </div>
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
            </div>
          </section>

          <section className="min-h-0 overflow-hidden flex flex-col gap-3">
            <div className="panel p-3">
              <div className="flex items-center justify-between mb-2">
                <h2 className="display-face text-lg">Live Build</h2>
                <span className="mono-face text-[10px] text-[var(--muted-foreground)]">
                  {selectedGoal ? checkpointLabel(selectedGoal.checkpointState) : 'No selection'}
                </span>
              </div>
              {selectedGoal ? (
                <>
                  <p className="text-xs text-[var(--foreground-soft)] mb-2">
                    {selectedGoal.title} · phase: {selectedGoal.activePhase || 'define'}
                  </p>
                  {selectedGoal.previewUrl ? (
                    <iframe
                      title={`Preview ${selectedGoal.id}`}
                      src={selectedGoal.previewUrl}
                      className="w-full h-[260px] rounded-md border border-[var(--border)] bg-white"
                    />
                  ) : (
                    <div className="h-[260px] rounded-md border border-[var(--border)] flex items-center justify-center text-xs text-[var(--muted-foreground)]">
                      Preview will appear here when the build stage emits a demo URL.
                    </div>
                  )}
                </>
              ) : (
                <div className="h-[260px] rounded-md border border-[var(--border)] flex items-center justify-center text-xs text-[var(--muted-foreground)]">
                  Select a goal to view live build output.
                </div>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-hidden">
              <ActivityFeed />
            </div>
          </section>

          <section className="panel p-3 flex flex-col min-h-0 overflow-hidden">
            <div className="flex items-center justify-between mb-2">
              <h2 className="display-face text-lg">Decide</h2>
              <span className="mono-face text-[10px] text-[var(--muted-foreground)]">Founder approvals</span>
            </div>

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <div className="flex items-center justify-between mb-2">
                <p className="mono-face text-[10px] uppercase tracking-[0.1em] text-[var(--muted-foreground)]">
                  Agent Force Productivity
                </p>
                <span className="mono-face text-[10px] text-[var(--muted-foreground)]">
                  {selectedGoalAgentRows.length} agents
                </span>
              </div>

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
                          {agent.latestOutput ? (
                            <p className="text-[10px] text-[var(--muted-foreground)] mt-1 line-clamp-2">{agent.latestOutput}</p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <div className="flex items-center justify-between mb-1">
                <p className="mono-face text-[10px] uppercase tracking-[0.1em] text-[var(--muted-foreground)]">
                  Objective Progress
                </p>
                <span className="mono-face text-[10px] text-[var(--muted-foreground)]">
                  {selectedGoalIterations.length} cycles
                </span>
              </div>

              {!selectedGoal ? (
                <p className="text-[10px] text-[var(--muted-foreground)]">Select a goal to inspect objective cycles.</p>
              ) : productivityLoading && selectedGoalIterations.length === 0 ? (
                <p className="text-[10px] text-[var(--muted-foreground)]">Loading objective progress...</p>
              ) : selectedGoalIterations.length === 0 ? (
                <p className="text-[10px] text-[var(--muted-foreground)]">
                  Objective iterations will appear after autonomous cycles run.
                </p>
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
                      {formatMetricValue(latestObjectiveIteration?.currentValue)} /{' '}
                      {formatMetricValue(latestObjectiveIteration?.targetValue)}
                    </p>
                    <div className="h-1 rounded-full bg-[var(--surface)] overflow-hidden mt-1">
                      <div
                        className="h-full bg-[linear-gradient(90deg,#d9d1be_0%,#91c9ac_100%)]"
                        style={{ width: `${latestObjectivePercent}%` }}
                      />
                    </div>
                    {latestObjectiveIteration?.summary ? (
                      <p className="text-[10px] text-[var(--muted-foreground)] mt-1 line-clamp-2">
                        {latestObjectiveIteration.summary}
                      </p>
                    ) : null}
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

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <div className="flex items-center justify-between mb-1">
                <p className="mono-face text-[10px] uppercase tracking-[0.1em] text-[var(--muted-foreground)]">
                  Foundation Pack
                </p>
                <span className="mono-face text-[10px] text-[var(--muted-foreground)]">
                  {selectedFoundationPack?.status || selectedGoal?.foundationStatus || 'needs_review'}
                </span>
              </div>
              {!selectedGoal ? (
                <p className="text-[10px] text-[var(--muted-foreground)]">Select a goal to review the foundation pack.</p>
              ) : !selectedFoundationPack ? (
                <p className="text-[10px] text-[var(--muted-foreground)]">
                  Foundation pack is being prepared. Refresh recommendations in a few seconds.
                </p>
              ) : (
                <>
                  <p className="text-[10px] text-[var(--foreground-soft)] line-clamp-3">
                    {selectedFoundationPack.objectiveStatement}
                  </p>
                  <p className="mono-face text-[9px] text-[var(--muted-foreground)] mt-1">
                    Revision {selectedFoundationPack.revisionCount} · Updated {new Date(selectedFoundationPack.updatedAt).toLocaleString()}
                  </p>
                  <textarea
                    value={foundationRevisionDraft}
                    onChange={(event) => setFoundationRevisionDraft(event.target.value)}
                    placeholder="Request revisions (scope, assumptions, constraints, risks)."
                    className="w-full mt-1.5 bg-[var(--background-alt)] border border-[var(--border)] rounded-md px-2 py-1 text-[10px] min-h-[56px]"
                  />
                  <div className="flex items-center gap-1.5 mt-1.5">
                    <button
                      onClick={handleApproveFoundation}
                      disabled={selectedFoundationPack.status === 'approved'}
                      className="text-[10px] px-2 py-1 rounded border border-[var(--accent)] disabled:opacity-40"
                    >
                      Approve Foundation Pack
                    </button>
                    <button
                      onClick={handleRequestFoundationRevisions}
                      disabled={!foundationRevisionDraft.trim()}
                      className="text-[10px] px-2 py-1 rounded border border-[var(--border)] disabled:opacity-40"
                    >
                      Request Revisions
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <div className="flex items-center justify-between mb-1">
                <p className="mono-face text-[10px] uppercase tracking-[0.1em] text-[var(--muted-foreground)]">
                  Recommended Next Actions
                </p>
                <span className="mono-face text-[10px] text-[var(--muted-foreground)]">
                  {selectedRecommendations.length} active
                </span>
              </div>
              {!selectedGoal ? (
                <p className="text-[10px] text-[var(--muted-foreground)]">Select a goal to view recommendations.</p>
              ) : selectedRecommendations.length === 0 ? (
                <p className="text-[10px] text-[var(--muted-foreground)]">No recommendations yet.</p>
              ) : (
                <div className="max-h-[140px] overflow-y-auto space-y-1 pr-1">
                  {selectedRecommendations.map((recommendation) => (
                    <div key={recommendation.id} className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] p-1.5">
                      <p className="text-[10px] text-[var(--foreground)]">{recommendation.title}</p>
                      <p className="text-[10px] text-[var(--foreground-soft)]">{recommendation.rationale}</p>
                      <p className="mono-face text-[9px] text-[var(--muted-foreground)]">{recommendation.expectedImpact}</p>
                      <button
                        onClick={() => handleApplyRecommendation(recommendation.id)}
                        disabled={recommendation.status !== 'active'}
                        className="mt-1 text-[9px] px-1.5 py-0.5 rounded border border-[var(--border)] disabled:opacity-40"
                      >
                        {recommendation.status === 'active' ? 'Apply Recommended' : 'Applied'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <div className="flex items-center justify-between mb-1">
                <p className="mono-face text-[10px] uppercase tracking-[0.1em] text-[var(--muted-foreground)]">
                  Outcome Credits
                </p>
                <span className="mono-face text-[10px] text-[var(--muted-foreground)]">
                  balance: {billingCredits?.account.creditsBalance ?? 0}
                </span>
              </div>
              <p className="text-[10px] text-[var(--foreground-soft)]">
                Pending charge preview: {billingCredits?.pendingChargePreview ?? 0} accepted outcome(s)
              </p>
              <div className="flex items-center gap-1.5 mt-1">
                <button
                  onClick={handleAcceptSelectedOutcome}
                  disabled={!selectedGoal?.outcomeId}
                  className="text-[10px] px-2 py-1 rounded border border-[var(--accent)] disabled:opacity-40"
                >
                  Accept Outcome
                </button>
              </div>
              <div className="max-h-[90px] overflow-y-auto space-y-1 pr-1 mt-1">
                {billingLedger.slice(0, 4).map((event) => (
                  <div key={event.id} className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] p-1.5">
                    <p className="mono-face text-[9px] text-[var(--muted-foreground)]">{event.eventType}</p>
                    <p className="text-[10px] text-[var(--foreground-soft)]">{event.creditsDelta} credit</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <div className="flex items-center justify-between mb-1">
                <p className="mono-face text-[10px] uppercase tracking-[0.1em] text-[var(--muted-foreground)]">
                  Mobile Builder
                </p>
                <span className="mono-face text-[10px] text-[var(--muted-foreground)]">
                  {selectedMobileState?.project.status || 'not started'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  value={mobileProjectNameDraft}
                  onChange={(event) => setMobileProjectNameDraft(event.target.value)}
                  placeholder="Project name"
                  className="flex-1 bg-[var(--background-alt)] border border-[var(--border)] rounded-md px-2 py-1 text-[10px]"
                />
                <button
                  onClick={handleCreateMobileProject}
                  disabled={!selectedGoal}
                  className="text-[10px] px-2 py-1 rounded border border-[var(--border)] disabled:opacity-40"
                >
                  Create
                </button>
                <button
                  onClick={handleBuildMobileProject}
                  disabled={!selectedMobileState?.project?.id}
                  className="text-[10px] px-2 py-1 rounded border border-[var(--border)] disabled:opacity-40"
                >
                  Build
                </button>
              </div>
              {selectedMobileState?.latestBuild ? (
                <p className="text-[10px] text-[var(--foreground-soft)] mt-1">
                  Latest build: {selectedMobileState.latestBuild.status}
                </p>
              ) : null}
            </div>

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <div className="flex items-center justify-between mb-2">
                <p className="mono-face text-[10px] uppercase tracking-[0.1em] text-[var(--muted-foreground)]">
                  Collaboration Controls
                </p>
                <span className="mono-face text-[10px] text-[var(--muted-foreground)]">
                  {selectedGoalCollaborators.length} collaborators
                </span>
              </div>
              {!selectedGoal ? (
                <p className="text-[10px] text-[var(--muted-foreground)]">Select a goal to manage collaborators.</p>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <input
                      value={collaboratorDraft}
                      onChange={(event) => setCollaboratorDraft(event.target.value)}
                      placeholder="teammate@example.com"
                      className="flex-1 bg-[var(--background-alt)] border border-[var(--border)] rounded-md px-2 py-1 text-[10px]"
                    />
                    <select
                      value={collaboratorRoleDraft}
                      onChange={(event) => setCollaboratorRoleDraft(event.target.value === 'editor' ? 'editor' : 'viewer')}
                      className="bg-[var(--background-alt)] border border-[var(--border)] rounded-md px-1.5 py-1 text-[10px]"
                    >
                      <option value="viewer">viewer</option>
                      <option value="editor">editor</option>
                    </select>
                    <button
                      onClick={handleAddCollaborator}
                      disabled={!collaboratorDraft.trim()}
                      className="text-[10px] px-2 py-1 rounded-md border border-[var(--border)] disabled:opacity-40"
                    >
                      Add
                    </button>
                  </div>
                  <div className="max-h-[90px] overflow-y-auto space-y-1 pr-1">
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
                            <button
                              onClick={() => handleRemoveCollaborator(collaborator.userId)}
                              className="text-[9px] px-1.5 py-0.5 rounded border border-[var(--border)]"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <div className="flex items-center justify-between mb-1">
                <p className="mono-face text-[10px] uppercase tracking-[0.1em] text-[var(--muted-foreground)]">
                  Coordinator + DAG
                </p>
                <button
                  onClick={handleGenerateGraph}
                  disabled={!selectedGoal}
                  className="text-[9px] px-1.5 py-0.5 rounded border border-[var(--border)] disabled:opacity-40"
                >
                  Generate Graph
                </button>
              </div>
              {!selectedGoal ? (
                <p className="text-[10px] text-[var(--muted-foreground)]">Select a goal to inspect coordinator state.</p>
              ) : governanceLoading ? (
                <p className="text-[10px] text-[var(--muted-foreground)]">Loading coordinator and DAG data...</p>
              ) : (
                <>
                  <p className="text-[10px] text-[var(--foreground-soft)]">
                    Status: {selectedGoalCoordinator?.status || 'unknown'} · Nodes: {selectedGoalGraph?.nodes.length || 0}
                  </p>
                  <p className="text-[10px] text-[var(--foreground)] line-clamp-2 mt-1">
                    {selectedGoalGraph?.graph?.strategySummary || 'No decomposition graph available yet.'}
                  </p>
                  <div className="flex items-center gap-1 mt-1.5">
                    <button
                      onClick={handleSeedMemory}
                      disabled={!selectedGoal || selectedGoalAgentRows.length === 0}
                      className="text-[9px] px-1.5 py-0.5 rounded border border-[var(--border)] disabled:opacity-40"
                    >
                      Seed Memory
                    </button>
                    <button
                      onClick={handleSendCoordinatorMessage}
                      disabled={!selectedGoal || selectedGoalAgentRows.length === 0}
                      className="text-[9px] px-1.5 py-0.5 rounded border border-[var(--border)] disabled:opacity-40"
                    >
                      Ping Coordinator
                    </button>
                  </div>
                  <div className="max-h-[90px] overflow-y-auto space-y-1 pr-1 mt-1.5">
                    {(selectedGoalCoordinator?.events || []).slice(0, 5).map((event) => (
                      <div key={event.id} className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] p-1.5">
                        <div className="flex items-center justify-between">
                          <p className="mono-face text-[9px] uppercase text-[var(--muted-foreground)]">{event.type}</p>
                          <p className="mono-face text-[9px] text-[var(--muted-foreground)]">{event.severity}</p>
                        </div>
                        <p className="text-[10px] text-[var(--foreground-soft)]">{event.summary}</p>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <div className="flex items-center justify-between mb-1">
                <p className="mono-face text-[10px] uppercase tracking-[0.1em] text-[var(--muted-foreground)]">
                  Cost Center
                </p>
                <span className="mono-face text-[10px] text-[var(--muted-foreground)]">
                  {selectedGoalCosts?.events.length || 0} events
                </span>
              </div>
              {!selectedGoal ? (
                <p className="text-[10px] text-[var(--muted-foreground)]">Select a goal to inspect cost telemetry.</p>
              ) : (
                <>
                  <p className="text-[10px] text-[var(--foreground-soft)]">
                    {selectedGoalCosts?.summary.totalTokens || 0} tokens ·{' '}
                    {formatUsd(selectedGoalCosts?.summary.totalCostUsd || 0)}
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

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <p className="mono-face text-[10px] text-[var(--muted-foreground)] mb-1">Build comments</p>
              <textarea
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                placeholder="Add a note while build runs; it queues for next checkpoint."
                className="w-full bg-transparent text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] resize-none outline-none text-xs min-h-[64px]"
              />
              <button
                onClick={submitComment}
                disabled={!selectedGoal || !commentDraft.trim()}
                className="mt-2 text-[10px] px-2.5 py-1 rounded-full border border-[var(--border)] text-[var(--foreground)] disabled:opacity-40"
              >
                Queue Comment
              </button>
            </div>

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <p className="mono-face text-[10px] text-[var(--muted-foreground)] mb-1">Checkpoint PRD delta</p>
              <textarea
                value={replanDraft}
                onChange={(e) => setReplanDraft(e.target.value)}
                placeholder="Describe required PRD changes. Applied at checkpoint only."
                className="w-full bg-transparent text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] resize-none outline-none text-xs min-h-[64px]"
              />
              <button
                onClick={submitReplan}
                disabled={!selectedGoal || !replanDraft.trim()}
                className="mt-2 text-[10px] px-2.5 py-1 rounded-full border border-[var(--accent)] text-[var(--foreground)] disabled:opacity-40"
              >
                Queue Replan
              </button>
            </div>

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <p className="mono-face text-[10px] text-[var(--muted-foreground)] mb-2">API key setup (account-level)</p>
              <div className="space-y-1.5 max-h-[180px] overflow-y-auto pr-1">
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
                      <button
                        onClick={() => saveSecret(provider)}
                        className="text-[10px] px-2 py-1 rounded-md border border-[var(--border)]"
                      >
                        Save
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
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

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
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

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <div className="flex items-center justify-between mb-1">
                <p className="mono-face text-[10px] text-[var(--muted-foreground)]">Deliverables history</p>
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
              </div>
              <div className="max-h-[140px] overflow-y-auto space-y-1 pr-1">
                {deliverablesLoading ? (
                  <p className="text-[10px] text-[var(--muted-foreground)]">Loading deliverables...</p>
                ) : (selectedGoal ? deliverablesByGoal[selectedGoal.id] || [] : []).length === 0 ? (
                  <p className="text-[10px] text-[var(--muted-foreground)]">No deliverables yet.</p>
                ) : (
                  (selectedGoal ? deliverablesByGoal[selectedGoal.id] || [] : []).map((item) => (
                    <a
                      key={item.id}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-[10px] border border-[var(--border)] rounded-md p-1.5 hover:border-[var(--accent)]"
                    >
                      <p className="mono-face uppercase text-[var(--muted-foreground)]">{item.type}</p>
                      <p className="text-[var(--foreground)] truncate">{item.filename}</p>
                    </a>
                  ))
                )}
              </div>
            </div>

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <p className="mono-face text-[10px] text-[var(--muted-foreground)] mb-1">Sandbox lifecycle</p>
              <p className="text-[10px] text-[var(--foreground-soft)]">
                {sandboxState.namespace || 'No sandbox namespace'} · status: {sandboxState.status || 'unknown'} · orphans:{' '}
                {sandboxState.orphanPreviewCount}
              </p>
              <div className="flex gap-1.5 mt-2">
                <button onClick={handleReconcileSandbox} className="text-[10px] px-2 py-1 rounded border border-[var(--border)]">
                  Reconcile
                </button>
                <button
                  onClick={handleTeardownSandbox}
                  disabled={!sandboxState.sandboxId}
                  className="text-[10px] px-2 py-1 rounded border border-[var(--border)] disabled:opacity-40"
                >
                  Teardown
                </button>
              </div>
            </div>

            <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
              <p className="mono-face text-[10px] text-[var(--muted-foreground)] mb-1">Queued comments</p>
              <div className="max-h-[120px] overflow-y-auto space-y-1 pr-1">
                {(selectedGoal ? commentsByGoal[selectedGoal.id] || [] : []).slice(-8).map((comment) => (
                  <div key={comment.id} className="text-[10px] border border-[var(--border)] rounded-md p-1.5">
                    <p className="mono-face uppercase text-[var(--muted-foreground)]">{comment.intent}</p>
                    <p className="text-[var(--foreground-soft)]">{comment.message}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 min-h-0 pr-1">
              {pendingTasks.length === 0 ? (
                <div className="h-24 flex items-center justify-center text-center">
                  <div>
                    <p className="display-face text-lg">No blockers</p>
                    <p className="text-xs text-[var(--muted-foreground)]">Agents are executing. You only step in when needed.</p>
                  </div>
                </div>
              ) : (
                pendingTasks.map((task) => <HumanTaskCard key={task.id} task={task} />)
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
