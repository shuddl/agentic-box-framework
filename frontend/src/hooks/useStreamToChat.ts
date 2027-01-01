import { useEffect, useRef } from 'react';
import { useStore } from '@/store';
import {
  OnStatusData,
  OnPlanData,
  OnStepData,
  OnPreviewData,
  OnHumanTaskData,
  OnCheckpointData,
  OnArtifactData,
  OnErrorData,
  OnDemoStageReadyData,
  OnSecretsMissingData,
  OnOutputData,
  OnStepProgressData,
  OnPreviewUpdatedData,
  OnVersionRollbackData,
  OnVariantsReadyData,
  OnIntakePrdReviewData,
  OnIntakeConsultantStateData,
  OnBuildApprovalRequiredData,
  OnPhaseCheckpointData,
  OnThemeSelectedData,
  OnDeckOutlineReadyData,
  OnDeckResearchReadyData,
  OnDeckSlideDraftData,
  OnDeckDesignLintData,
  OnExportProgressData,
  OnPdfReadyData,
  OnNarrativeConflictsData,
  OnInvestorReportCardData,
  OnPrdOutlineReadyData,
  OnScopeRisksReadyData,
  OnPricingReadyData,
  OnFunnelDiagnosisReadyData,
  OnExperimentPlanReadyData,
  OnGrowthLabCompleteData,
  OnInstrumentationTasksReadyData,
  OnOperateCompleteData,
  OnDeployPlanReadyData,
  OnOpsChecksReadyData,
  OnPlanReviewData
} from '@/types/streaming';
import { streamGoal } from '@/lib/api';
import { shouldAppendAssistantMessage, shouldAppendIntakeReview } from '@/lib/intake-review-dedup';
import type { BuildStep, GoalStatus, CheckpointState, HumanTaskPriority, DesignPhilosophy, CanonicalPrd } from '@/types';
import type { SlideSpec } from '@/types/presentation-types';

function makeId() {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function applyTheme(philosophy: string) {
  const el = document.documentElement;
  el.classList.add('theme-transitioning');
  el.setAttribute('data-theme', philosophy);
  try { localStorage.setItem('agentbox-theme', philosophy); } catch { /* ignore */ }
  setTimeout(() => el.classList.remove('theme-transitioning'), 650);
}

export function useStreamToChat(projectId: string | null) {
  const addMessage = useStore((s) => s.addMessage);
  const updateMessage = useStore((s) => s.updateMessage);
  const updateProject = useStore((s) => s.updateProject);
  const setPreviewUrl = useStore((s) => s.setPreviewUrl);
  const setPreviewLoading = useStore((s) => s.setPreviewLoading);
  const setConnected = useStore((s) => s.setConnected);
  const upsertHumanTask = useStore((s) => s.upsertHumanTask);
  const setActiveTheme = useStore((s) => s.setActiveTheme);
  const hydrated = useStore((s) => s.hydrated);
  const projectExists = useStore((s) => s.projects.some((p) => p.id === projectId));
  const projectStatus = useStore((s) => s.projects.find((p) => p.id === projectId)?.status ?? null);

  // Track the current progress message so steps can update it
  const progressMsgIdRef = useRef<string | null>(null);
  const stepsRef = useRef<BuildStep[]>([]);

  useEffect(() => {
    if (!projectId) return;

    // Guard: don't open SSE until the store is fully hydrated AND the project
    // exists in the store. Both conditions must be true to avoid the race where
    // events arrive before project data is available, causing 299+ console errors.
    if (!hydrated || !projectExists) return;

    // Don't open SSE for finished projects — all events were already processed
    // during the original build session. Reconnecting would cause duplicate
    // messages and rapid state updates that trigger React error #185.
    if (projectStatus === 'completed' || projectStatus === 'failed') return;

    let mounted = true;
    setConnected(true);

    const cleanup = streamGoal(projectId, {
      onStatus: (data: OnStatusData) => {
        if (!mounted) return;
        const statusMap: Record<string, string> = {
          queued: 'queued',
          planning: 'planning',
          running: 'building',
          executing: 'building',
          deploying: 'deploying',
          completed: 'completed',
          failed: 'failed',
          paused: 'paused',
        };
        const mapped = statusMap[data.status] ?? data.status;
        updateProject(projectId, {
          status: mapped as GoalStatus,
          ...(data.totalSteps ? { totalSteps: data.totalSteps } : {}),
          ...(data.checkpointState ? { checkpointState: data.checkpointState as CheckpointState } : {}),
        });

        if (data.message) {
          addMessage(projectId, {
            id: makeId(),
            projectId,
            type: 'assistant',
            content: data.message,
            timestamp: new Date().toISOString(),
          });
        }
      },

      onPlan: (data: OnPlanData) => {
        if (!mounted) return;
        const msgId = makeId();
        progressMsgIdRef.current = msgId;
        const steps: BuildStep[] = data.plan.steps.map((s, i) => ({
          id: `step_${i}`,
          description: s.description,
          status: 'pending' as const,
        }));
        stepsRef.current = steps;

        addMessage(projectId, {
          id: msgId,
          projectId,
          type: 'progress',
          content: `Planning ${steps.length} steps`,
          steps,
          timestamp: new Date().toISOString(),
        });

        updateProject(projectId, {
          status: 'planning',
          totalSteps: data.totalSteps ?? steps.length,
        });
      },

      onStep: (data: OnStepData) => {
        if (!mounted) return;
        const msgId = progressMsgIdRef.current;
        if (msgId && stepsRef.current.length > 0) {
          const stepIdx = (data.stepNumber ?? 1) - 1;
          const updatedSteps = stepsRef.current.map((s, i) => {
            if (i < stepIdx) return { ...s, status: 'completed' as const };
            if (i === stepIdx) return { ...s, status: data.status === 'completed' ? 'completed' as const : 'running' as const, description: data.description || s.description };
            return s;
          });
          stepsRef.current = updatedSteps;
          updateMessage(projectId, msgId, { steps: updatedSteps });
        }

        const progress = data.totalSteps
          ? Math.round(((data.stepNumber ?? 0) / data.totalSteps) * 100)
          : undefined;

        updateProject(projectId, {
          status: 'building',
          currentStep: data.description,
          ...(progress !== undefined ? { progress } : {}),
        });
      },

      onPreview: (data: OnPreviewData) => {
        if (!mounted) return;
        setPreviewUrl(data.previewUrl);
        setPreviewLoading(true);
        const version = (data as { version?: number }).version ?? 1;
        useStore.getState().setBuildVersion(version);
        updateProject(projectId, { previewUrl: data.previewUrl });

        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'version',
          content: 'Live preview is ready',
          previewUrl: data.previewUrl,
          versionLabel: 'Preview ready',
          timestamp: new Date().toISOString(),
        });
      },

      onHumanTask: (data: OnHumanTaskData) => {
        if (!mounted) return;
        const task = {
          id: data.id,
          goalId: data.goalId || projectId,
          goalTitle: data.goalTitle || '',
          task: data.task,
          reason: data.reason || '',
          context: data.context || '',
          afterCompletion: data.afterCompletion || '',
          priority: (data.priority || 'medium') as HumanTaskPriority,
          timeSensitive: data.timeSensitive ?? false,
          status: 'pending' as const,
          createdAt: data.createdAt || new Date().toISOString(),
        };
        upsertHumanTask(task);

        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'approval',
          content: task.task,
          humanTask: task,
          approvalStatus: 'pending',
          timestamp: new Date().toISOString(),
        });
      },

      onCheckpoint: (data: OnCheckpointData) => {
        if (!mounted) return;
        updateProject(projectId, {
          checkpointState: data.status as CheckpointState,
          pendingCommentCount: data.pendingCommentCount,
        });

        if (data.message) {
          addMessage(projectId, {
            id: makeId(),
            projectId,
            type: 'assistant',
            content: data.message,
            timestamp: new Date().toISOString(),
          });
        }
      },

      onArtifact: (data: OnArtifactData) => {
        if (!mounted) return;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'version',
          content: `Created ${data.filename}`,
          versionLabel: data.filename,
          timestamp: new Date().toISOString(),
        });
      },

      onComplete: () => {
        if (!mounted) return;
        // Mark all remaining steps as completed
        const msgId = progressMsgIdRef.current;
        if (msgId && stepsRef.current.length > 0) {
          const allDone = stepsRef.current.map((s) => ({ ...s, status: 'completed' as const }));
          stepsRef.current = allDone;
          updateMessage(projectId, msgId, { steps: allDone });
        }

        updateProject(projectId, { status: 'completed', progress: 100 });

        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'completion',
          content: 'Your build is complete.',
          hasPdf: true,
          taskIdForPdf: projectId,
          timestamp: new Date().toISOString(),
        });
      },

      onError: (data: OnErrorData) => {
        if (!mounted) return;
        updateProject(projectId, { status: 'failed' });

        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'error',
          content: data.error || 'Something went wrong',
          timestamp: new Date().toISOString(),
        });
      },

      onDemoStageReady: (data: OnDemoStageReadyData) => {
        if (!mounted) return;
        if (data.previewUrl) {
          setPreviewUrl(data.previewUrl);
          setPreviewLoading(true);
          updateProject(projectId, { latestDemoUrl: data.previewUrl, previewUrl: data.previewUrl });
        }
      },

      onSecretsMissing: (data: OnSecretsMissingData) => {
        if (!mounted) return;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'error',
          content: `Missing API keys: ${data.missingProviders.join(', ')}. Add them in settings.`,
          timestamp: new Date().toISOString(),
        });
      },

      onOutput: (data: OnOutputData) => {
        if (!mounted) return;
        const existing = useStore.getState().messagesByProject[projectId] ?? [];
        if (!shouldAppendAssistantMessage(existing, data.content)) return;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'assistant',
          content: data.content,
          timestamp: new Date().toISOString(),
        });
      },

      onStepProgress: (data: OnStepProgressData) => {
        if (!mounted) return;
        let content = data.message || '';
        if (!content) {
          switch (data.subStep) {
            case 'decomposing':
              content = `Breaking your app into ${data.totalBatches ?? '?'} manageable batches (${data.totalFiles ?? '?'} files total)...`;
              break;
            case 'batch_building':
              content = `Building batch ${(data.batchIndex ?? 0) + 1}/${data.totalBatches ?? '?'}: ${(data.files ?? []).join(', ')}`;
              break;
            case 'batch_checkpoint':
              content = `Checkpoint saved (${data.filesGenerated ?? 0}/${data.totalFiles ?? '?'} files generated)`;
              break;
          }
        }
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'assistant',
          content,
          timestamp: new Date().toISOString(),
        });
      },

      onPreviewUpdated: (data: OnPreviewUpdatedData) => {
        if (!mounted) return;
        if (data.previewUrl) {
          const cacheBust = `${data.previewUrl}${data.previewUrl.includes('?') ? '&' : '?'}_t=${Date.now()}`;
          setPreviewUrl(cacheBust);
          setPreviewLoading(true);
          // Use version from backend if available, otherwise increment
          if (data.version) {
            useStore.getState().setBuildVersion(data.version);
          } else {
            const currentV = useStore.getState().buildVersion ?? 1;
            useStore.getState().setBuildVersion(currentV + 1);
          }
        }

        const version = data.version ?? useStore.getState().buildVersion;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'version',
          content: data.explanation || 'Preview updated',
          versionLabel: version ? `v${version}` : `Updated ${data.changedFiles?.length || 0} file(s)`,
          previewUrl: data.previewUrl,
          changedFiles: data.changedFiles,
          timestamp: new Date().toISOString(),
        });
      },

      onVersionRollback: (data: OnVersionRollbackData) => {
        if (!mounted) return;
        useStore.getState().setBuildVersion(data.rolledBackTo);
        if (data.previewUrl) {
          const cacheBust = `${data.previewUrl}${data.previewUrl.includes('?') ? '&' : '?'}_t=${Date.now()}`;
          setPreviewUrl(cacheBust);
          setPreviewLoading(true);
        }
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'version',
          content: data.reason || `Rolled back to v${data.rolledBackTo}`,
          versionLabel: `v${data.rolledBackTo} (restored)`,
          previewUrl: data.previewUrl,
          timestamp: new Date().toISOString(),
        });
      },

      onVariantsReady: (data: OnVariantsReadyData) => {
        if (!mounted) return;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'variants',
          content: `Generated ${data.variants.length} landing page variants. Click to preview each one.`,
          variants: data.variants,
          timestamp: new Date().toISOString(),
        });
      },

      onIntakePrdReview: (data: OnIntakePrdReviewData) => {
        if (!mounted) return;
        const existing = useStore.getState().messagesByProject[projectId] ?? [];
        if (!shouldAppendIntakeReview(existing)) return;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'intake_prd_review',
          content: data.summary ?? '',
          // Consultative flow sends proposal; legacy pitch deck/PRD studio sends prd
          intakeProposal: data.proposal as import('@/types').UserFacingProposal | undefined,
          intakePrd: data.prd as CanonicalPrd,
          intakePriceCents: data.priceCents,
          intakeIsSmartShortcut: data.isSmartShortcut,
          approvalStatus: 'pending',
          timestamp: new Date().toISOString(),
        });
      },

      onIntakeConsultantState: (data: OnIntakeConsultantStateData) => {
        if (!mounted) return;
        useStore.getState().setConsultantState({
          phase: data.phase as string,
          requirements: data.requirements as Record<string, unknown>,
          assumptions: data.assumptions as Array<{ field: string; assumption: string; confirmed: boolean }>,
          turnCount: data.turnCount as number,
        });
      },

      onBuildApprovalRequired: (data: OnBuildApprovalRequiredData) => {
        if (!mounted) return;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'build_approval',
          content: data.message,
          buildApproval: {
            message: data.message,
            totalSteps: data.totalSteps,
            steps: (data as { plan?: { steps?: Array<{ description: string; action: string }> } }).plan?.steps ?? [],
          },
          approvalStatus: 'pending',
          timestamp: new Date().toISOString(),
        });
      },

      onPhaseCheckpoint: (data: OnPhaseCheckpointData) => {
        if (!mounted) return;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'phase_checkpoint',
          content: `Phase ${data.phase}: ${data.phaseName}`,
          phaseCheckpoint: {
            phase: data.phase,
            phaseName: data.phaseName,
            criteria: data.criteria as Array<{ criterion: string; status: 'pass' | 'warn' | 'fail'; detail: string }>,
            overallStatus: data.overallStatus as 'pass' | 'warn' | 'fail',
            previewUrl: data.previewUrl,
          },
          approvalStatus: 'pending',
          timestamp: new Date().toISOString(),
        });
      },

      onThemeSelected: (data: OnThemeSelectedData) => {
        if (!mounted) return;
        if (data.philosophy) {
          setActiveTheme(data.philosophy as DesignPhilosophy);
          applyTheme(data.philosophy);
        }
      },

      onDeckOutlineReady: (data: OnDeckOutlineReadyData) => {
        if (!mounted) return;
        useStore.getState().setActiveModule('pitch_deck');
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'progress',
          content: `Deck outline: ${data.outline.length} slides planned`,
          steps: data.outline.map((s, i) => ({
            id: `slide_${i}`,
            description: `${s.slideType}: ${s.objective}`,
            status: 'pending' as const,
          })),
          timestamp: new Date().toISOString(),
        });
      },

      onDeckResearchReady: (data: OnDeckResearchReadyData) => {
        if (!mounted) return;
        const totalCitations = data.research.reduce((sum, r) => sum + r.citations.length, 0);
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'assistant',
          content: `Research complete: ${totalCitations} citations found across ${data.research.length} slides`,
          timestamp: new Date().toISOString(),
        });
      },

      onDeckSlideDraft: (data: OnDeckSlideDraftData) => {
        if (!mounted) return;
        const setDeckSlides = useStore.getState().setDeckSlides;
        const current = useStore.getState().deckSlides;
        // Accumulate slides into the array — extend if needed, update if exists.
        // The old code only created a 1-element array on first slide, then tried
        // to update by index — which failed for slides beyond index 0.
        const idx = data.slideIndex ?? current.length;
        const updated = [...current];
        // Extend array with nullish placeholders if needed
        while (updated.length <= idx) {
          updated.push({ index: updated.length, slideType: 'title', headline: '', bullets: [], visualSlot: '', speakerNotes: '', citations: [], lintStatus: 'pass' as const, lintIssues: [] });
        }
        updated[idx] = data.slide as SlideSpec;
        setDeckSlides(updated);
      },

      onDeckDesignLint: (data: OnDeckDesignLintData) => {
        if (!mounted) return;
        // Store lint results in Zustand so SlidePanel can render lint status indicators
        const setDeckLintResults = useStore.getState().setDeckLintResults;
        setDeckLintResults({
          warnings: data.warnings,
          fixesApplied: data.fixesApplied,
          requiresInput: data.requiresInput,
        });
        const content = data.requiresInput
          ? `Design lint found issues that need your input:\n${data.warnings.map((w) => `- ${w}`).join('\n')}`
          : `Design lint passed.${data.fixesApplied.length > 0 ? ` Auto-fixes applied: ${data.fixesApplied.join(', ')}` : ''}`;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: data.requiresInput ? 'approval' : 'assistant',
          content,
          approvalStatus: data.requiresInput ? 'pending' : undefined,
          timestamp: new Date().toISOString(),
        });
      },

      onExportProgress: (data: OnExportProgressData) => {
        if (!mounted) return;
        if (data.percent >= 100) {
          addMessage(projectId, {
            id: makeId(),
            projectId,
            type: 'version',
            content: `${data.format.toUpperCase()} export ready`,
            versionLabel: `${data.format.toUpperCase()} export`,
            timestamp: new Date().toISOString(),
          });
        }
      },

      onPdfReady: (data: OnPdfReadyData) => {
        if (!mounted) return;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'version',
          content: `Your pitch deck PDF is ready`,
          versionLabel: 'Deck PDF ready',
          previewUrl: data.downloadUrl,
          timestamp: new Date().toISOString(),
        });
      },

      onNarrativeConflicts: (data: OnNarrativeConflictsData) => {
        if (!mounted) return;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'assistant',
          content: `Narrative consistency check: ${data.coherenceScore}/100\n\n${data.conflicts.map((c: { slides: string[]; issue: string; resolution: string }) => `**${c.slides.join(' \u2194 ')}**: ${c.issue}\n\u2192 ${c.resolution}`).join('\n\n')}`,
          timestamp: new Date().toISOString(),
        });
      },

      onInvestorReportCard: (data: OnInvestorReportCardData) => {
        if (!mounted) return;
        const slideLines = data.slideRatings.map(
          (r: { slide: string; credibility: number; issue: string; recommendation: string }) =>
            `| ${r.slide} | ${r.credibility}/100 | ${r.issue} | ${r.recommendation} |`
        );
        const table = slideLines.length > 0
          ? `| Slide | Credibility | Issue | Recommendation |\n|---|---|---|---|\n${slideLines.join('\n')}`
          : '_No slide ratings available._';

        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'assistant',
          content: [
            `**Investor Cognitive Attack Report**`,
            ``,
            `**Overall Credibility:** ${data.overallCredibility}/100`,
            `**Dominant Objection:** ${data.dominantObjection}`,
            `**Raise Success Probability:** ${data.raiseSuccessProbability}% \u2192 ${data.postRewriteProbability}% (after rewrites)`,
            ``,
            table,
          ].join('\n'),
          timestamp: new Date().toISOString(),
        });
      },

      onPrdOutlineReady: (data: OnPrdOutlineReadyData) => {
        if (!mounted) return;
        useStore.getState().setActiveModule('prd_studio');
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'progress',
          content: `PRD outline: ${data.sections.length} sections`,
          steps: data.sections.map((s, i) => ({
            id: `section_${i}`,
            description: s,
            status: 'pending' as const,
          })),
          timestamp: new Date().toISOString(),
        });
      },

      onPrdDraftReady: () => {
        if (!mounted) return;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'version',
          content: 'PRD draft complete',
          versionLabel: 'PRD v1',
          timestamp: new Date().toISOString(),
        });
      },

      onScopeRisksReady: (data: OnScopeRisksReadyData) => {
        if (!mounted) return;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'assistant',
          content: `Scope analysis: ${data.risks.length} risks identified, ${data.scopeWarnings.length} warnings`,
          timestamp: new Date().toISOString(),
        });
      },

      onPricingReady: (data: OnPricingReadyData) => {
        if (!mounted) return;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'assistant',
          content: `Estimated build cost: $${(data.estimatedCostCents / 100).toFixed(2)}`,
          timestamp: new Date().toISOString(),
        });
      },

      onFunnelDiagnosisReady: (data: OnFunnelDiagnosisReadyData) => {
        if (!mounted) return;
        useStore.getState().setActiveModule('growth_lab');
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'assistant',
          content: `Funnel analysis complete. Biggest drop-off: **${data.biggestDropOff}**\n\n${data.diagnosis}`,
          timestamp: new Date().toISOString(),
        });
      },

      onExperimentPlanReady: (data: OnExperimentPlanReadyData) => {
        if (!mounted) return;
        useStore.getState().setGrowthData({
          experiments: data.experiments ?? [],
          funnelStages: [],
          biggestDropOff: '',
        });
        useStore.getState().setActiveModule('growth_lab');
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'version',
          content: `Generated ${(data.experiments ?? []).length} growth experiments`,
          versionLabel: `${(data.experiments ?? []).length} experiments`,
          timestamp: new Date().toISOString(),
        });
      },

      onGrowthLabComplete: (data: OnGrowthLabCompleteData) => {
        if (!mounted) return;
        useStore.getState().setGrowthData({
          experiments: data.experiments,
          funnelStages: data.funnelStages,
          biggestDropOff: data.biggestDropOff,
        });
      },

      onInstrumentationTasksReady: (data: OnInstrumentationTasksReadyData) => {
        if (!mounted) return;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'assistant',
          content: `Instrumentation plan: ${data.tasks.length} tracking tasks`,
          timestamp: new Date().toISOString(),
        });
      },

      onRunbookReady: () => {
        if (!mounted) return;
        useStore.getState().setActiveModule('deploy_operate');
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'version',
          content: 'Operational runbook generated',
          versionLabel: 'Runbook v1',
          timestamp: new Date().toISOString(),
        });
      },

      onOperateComplete: (data: OnOperateCompleteData) => {
        if (!mounted) return;
        useStore.getState().setOperateData({
          runbookId: data.runbookId,
          runbookMd: data.runbookMd,
          checklist: data.checklist,
          playbooks: data.playbooks,
          slos: data.slos,
          runbookUrl: data.runbookUrl,
        });
        useStore.getState().setActiveModule('deploy_operate');
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'version',
          content: `Operations runbook generated — ${data.slos.length} SLOs, ${data.playbooks.length} playbooks`,
          versionLabel: 'Runbook v1',
          timestamp: new Date().toISOString(),
        });
      },

      onDeployPlanReady: (data: OnDeployPlanReadyData) => {
        if (!mounted) return;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'assistant',
          content: `Deployment checklist: ${data.checklist.length} items across pre-deploy, deploy, post-deploy`,
          timestamp: new Date().toISOString(),
        });
      },

      onOpsChecksReady: (data: OnOpsChecksReadyData) => {
        if (!mounted) return;
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'assistant',
          content: `${data.playbooks.length} incident playbooks + ${data.slos.length} SLOs defined`,
          timestamp: new Date().toISOString(),
        });
      },

      onPlanReview: (data: OnPlanReviewData) => {
        if (!mounted) return;
        addMessage(projectId, {
          id: `plan_review_${Date.now()}`,
          projectId,
          type: 'plan_review',
          content: data.message ?? 'Review your plan below.',
          planReview: { plan: data.plan, message: data.message },
          timestamp: new Date().toISOString(),
        });
      },
    });

    return () => {
      mounted = false;
      cleanup();
      setConnected(false);
      progressMsgIdRef.current = null;
      stepsRef.current = [];
    };
  }, [projectId, hydrated, projectExists, projectStatus, addMessage, updateMessage, updateProject, setPreviewUrl, setPreviewLoading, setConnected, upsertHumanTask, setActiveTheme]);
}
