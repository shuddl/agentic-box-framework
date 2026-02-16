'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@/store';
import {
  API_BASE,
  USER_ID,
  createGoalComment,
  getSandboxStatus,
  getSecretStatus,
  listGoalDeliverables,
  listGoalComments,
  listGoals,
  listHumanTasks,
  replanGoal,
  reconcileSandbox,
  streamGoal,
  teardownSandbox,
  trackAnalytics,
  upsertSecret,
  type SecretStatusItem,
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

const ACTIVE_STATUSES = new Set(['planning', 'building', 'deploying', 'growing', 'operating']);
const PROVIDERS: SecretProfileStatus['provider'][] = ['anthropic', 'openai', 'github', 'stripe', 'resend'];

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
  };
}

function checkpointLabel(state?: Goal['checkpointState']): string {
  if (state === 'awaiting_input') return 'Awaiting Founder Input';
  if (state === 'replanning') return 'Replanning';
  if (state === 'resumed') return 'Resumed';
  return 'Running';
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
    setConnected(cleanups.current.size > 0);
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
            detail: `${data.totalTokens} tokens | ${data.duration}s`,
            timestamp: new Date().toISOString(),
          });
          cleanups.current.delete(goalId);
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
      });

      cleanups.current.set(goalId, cleanup);
      syncConnectedState();
    },
    [updateGoal, addActivity, upsertHumanTask, syncConnectedState, refreshComments]
  );

  useEffect(() => {
    const map = cleanups.current;
    return () => {
      map.forEach((cleanup) => cleanup());
      map.clear();
      setConnected(false);
    };
  }, [setConnected]);

  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      try {
        const [{ tasks }, humanTaskResponse, secretResponse] = await Promise.all([
          listGoals(100),
          listHumanTasks(),
          getSecretStatus(),
        ]);
        if (cancelled) return;

        const mappedGoals = tasks.map(mapTaskToGoal);
        setGoals(mappedGoals);
        setHumanTasks(humanTaskResponse.humanTasks);

        const statusMap: Record<string, SecretStatusItem> = {};
        for (const entry of secretResponse.secrets) statusMap[entry.provider] = entry;
        setSecretStatus(statusMap);

        if (mappedGoals[0]) {
          setSelectedGoalId(mappedGoals[0].id);
          refreshComments(mappedGoals[0].id);
          refreshDeliverables(mappedGoals[0].id);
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
  }, [setGoals, setHumanTasks, attachStream, addActivity, refreshComments, refreshDeliverables]);

  useEffect(() => {
    if (selectedGoal?.id) {
      refreshComments(selectedGoal.id);
      refreshDeliverables(selectedGoal.id, deliverablesFilter);
    }
  }, [selectedGoal?.id, refreshComments, refreshDeliverables, deliverablesFilter]);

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
    },
    [attachStream, refreshComments]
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

  return (
    <div className="h-screen overflow-hidden p-3 md:p-4">
      <div className="h-full panel-strong p-3 md:p-4 flex flex-col overflow-hidden">
        <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 pb-4 border-b border-[var(--border)]">
          <div>
            <p className="mono-face text-[10px] tracking-[0.2em] text-[var(--muted-foreground)] uppercase">AgentBox</p>
            <h1 className="display-face text-3xl md:text-4xl leading-none">Ship outcomes, not prompts.</h1>
            <p className="text-xs md:text-sm text-[var(--foreground-soft)] mt-1">
              Founder Product Loop: Define / Execute / Decide / Deliver
            </p>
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
                      <p className="text-xs text-[var(--muted-foreground)]">Define your first goal and launch execution.</p>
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
