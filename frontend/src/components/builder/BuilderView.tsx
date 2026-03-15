'use client';

import { useCallback, useState } from 'react';
import { useStore, type DeckSlideSpec } from '@/store';
import { useSplitPane } from '@/hooks/useSplitPane';
import { useStreamToChat } from '@/hooks/useStreamToChat';
import { createGoalComment, sendIntakeAction, deckAction } from '@/lib/api';
import TopBar from './TopBar';
import ChatPane from './ChatPane';
import PreviewPane from './PreviewPane';
import DeckWorkspace from './workspaces/DeckWorkspace';
import PrdWorkspace from './workspaces/PrdWorkspace';
import GrowthWorkspace from './workspaces/GrowthWorkspace';
import OperateWorkspace from './workspaces/OperateWorkspace';
import ImageGenerator from './workspaces/ImageGenerator';
import SpecialistAgentsPanel from './workspaces/SpecialistAgentsPanel';
import AgentsPanel from './workspaces/AgentsPanel';
import ControlPanel from './ControlPanel';
import ProjectRecovery from './ProjectRecovery';
import CustomDomainSettings from './CustomDomainSettings';
import ErrorBoundary from '@/components/ErrorBoundary';

interface BuilderViewProps {
  clerkEnabled: boolean;
}

export default function BuilderView({ clerkEnabled }: BuilderViewProps) {
  const hydrated = useStore((s) => s.hydrated);
  const selectedProjectId = useStore((s) => s.selectedProjectId);
  const projects = useStore((s) => s.projects);
  const addMessage = useStore((s) => s.addMessage);
  const updateProject = useStore((s) => s.updateProject);
  const activeModule = useStore((s) => s.activeModule);
  const setActiveModule = useStore((s) => s.setActiveModule);
  const deckSlides = useStore((s) => s.deckSlides);
  const mobilePane = useStore((s) => s.mobilePane);
  const previewUrl = useStore((s) => s.previewUrl);
  const buildVersion = useStore((s) => s.buildVersion);
  const project = projects.find((p) => p.id === selectedProjectId);

  // M9.2 — tab state for the agents module (AI Consultants vs Automation Agents)
  const [agentsTab, setAgentsTab] = useState<'consultants' | 'automation'>('consultants');

  const { ratio, containerRef, onMouseDown } = useSplitPane();

  useStreamToChat(selectedProjectId);

  // Guard: don't render the full split-pane layout until the store has loaded
  // projects from the API. This prevents the cascade of 299 console errors caused
  // by SSE and child components trying to read project data before it exists.
  if (!hydrated) {
    return (
      <div className="flex h-screen flex-col">
        <TopBar projectTitle={undefined} clerkEnabled={clerkEnabled} />
        <div className="flex flex-1 items-center justify-center bg-[var(--bg-primary)]">
          <div className="flex flex-col items-center gap-3">
            <div className="h-8 w-8 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin" />
            <span className="text-sm text-[var(--text-muted)]">Loading your projects...</span>
          </div>
        </div>
      </div>
    );
  }

  const isActive = project && !['completed', 'failed'].includes(project.status);

  const handleSend = useCallback(
    async (message: string) => {
      if (!selectedProjectId) return;

      addMessage(selectedProjectId, {
        id: `user_${Date.now()}`,
        projectId: selectedProjectId,
        type: 'user',
        content: message,
        timestamp: new Date().toISOString(),
      });

      // During intake/planning, route through intake endpoint for conversational flow
      const isIntakePhase = project?.status === 'planning' || project?.status === 'queued';

      if (isIntakePhase) {
        try {
          await sendIntakeAction(selectedProjectId, { type: 'message', text: message });
        } catch {
          // Intake not active (409) or other error — fall back to comment
          await createGoalComment(selectedProjectId, message, 'note').catch(() => {});
        }
      } else {
        // For completed projects with a preview, trigger an iterative update cycle.
        // Set status to 'building' BEFORE the API call so useStreamToChat re-opens
        // the SSE connection in time to receive the orchestrator's broadcasts.
        const isCompleted = project?.status === 'completed';
        if (isCompleted) {
          updateProject(selectedProjectId, { status: 'building' });
        }

        // Add immediate acknowledgment so user knows the request was received
        addMessage(selectedProjectId, {
          id: `ack_${Date.now()}`,
          projectId: selectedProjectId,
          type: 'assistant',
          content: isCompleted
            ? 'Updating your app — you\'ll see changes in the preview shortly...'
            : 'Got it — updating your app...',
          timestamp: new Date().toISOString(),
        });

        try {
          // Use 'change_request' for completed projects so the backend routes
          // to the iterate path AND billing tracks the update correctly.
          // For in-progress builds, use 'note' to queue for the next checkpoint.
          await createGoalComment(selectedProjectId, message, isCompleted ? 'change_request' : 'note');
        } catch {
          // Comment failed — revert status if we changed it
          if (isCompleted) {
            updateProject(selectedProjectId, { status: 'completed' });
          }
        }
      }
    },
    [selectedProjectId, addMessage, updateProject, project?.status],
  );

  // Task 10: Activating a specialist agent sends its prompt as a chat message
  // and immediately returns to the default (preview) module so the user can
  // watch the response stream.
  const handleAgentActivate = useCallback(
    async (prompt: string) => {
      await handleSend(prompt);
      setActiveModule('default');
    },
    [handleSend, setActiveModule],
  );

  const handleSlideAction = useCallback(
    async (slideIndex: number, action: string) => {
      if (!selectedProjectId) return;
      try {
        const { slide } = await deckAction(selectedProjectId, slideIndex, action);
        if (slide) {
          useStore.getState().updateDeckSlide(slideIndex, slide as Partial<DeckSlideSpec>);
        }
      } catch {
        // Fallback: post as a comment so the orchestrator can pick it up
        createGoalComment(selectedProjectId, `[slide-action] slide=${slideIndex} action=${action}`, 'change_request').catch(() => {});
      }
    },
    [selectedProjectId],
  );

  const renderWorkspace = () => {
    if (activeModule === 'pitch_deck' && deckSlides.length > 0 && selectedProjectId) {
      return <DeckWorkspace slides={deckSlides} taskId={selectedProjectId} onSlideAction={handleSlideAction} />;
    }
    if (activeModule === 'prd_studio' && selectedProjectId) {
      return <PrdWorkspace prdMarkdown="" taskId={selectedProjectId} evaluatorScores={{}} />;
    }
    if (activeModule === 'growth_lab' && selectedProjectId) {
      // GrowthWorkspace is self-fetching from the growth API — no props needed beyond taskId.
      return <GrowthWorkspace taskId={selectedProjectId} />;
    }
    if (activeModule === 'deploy_operate' && selectedProjectId) {
      // OperateWorkspace is self-fetching from the operate API — no props needed beyond taskId.
      return <OperateWorkspace taskId={selectedProjectId} />;
    }
    if (activeModule === 'image_generator') {
      return <ImageGenerator />;
    }
    if (activeModule === 'agents') {
      return (
        <div className="flex flex-col h-full">
          {/* Tab bar */}
          <div className="flex border-b border-[var(--border)] px-4 shrink-0">
            <button
              onClick={() => setAgentsTab('consultants')}
              className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                agentsTab === 'consultants'
                  ? 'border-[#22c55e] text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              AI Consultants
            </button>
            <button
              onClick={() => setAgentsTab('automation')}
              className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                agentsTab === 'automation'
                  ? 'border-[#22c55e] text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Automation Agents
            </button>
          </div>
          {/* Tab content */}
          <div className="flex-1 overflow-hidden">
            {agentsTab === 'consultants' ? (
              <SpecialistAgentsPanel onActivate={handleAgentActivate} />
            ) : (
              selectedProjectId && <AgentsPanel taskId={selectedProjectId} />
            )}
          </div>
        </div>
      );
    }
    if (activeModule === 'control_panel' && selectedProjectId) {
      return (
        <ControlPanel
          taskId={selectedProjectId}
          publishedUrl={previewUrl ?? null}
          buildVersion={buildVersion}
        />
      );
    }
    // Defensive hydration: show recovery UI for missing/failed/preview-less projects
    const projectMissing = selectedProjectId && !project;
    const projectFailed = project?.status === 'failed';
    const previewUnavailable = project?.status === 'completed' && !previewUrl;
    if (activeModule === 'default' && (projectMissing || projectFailed || previewUnavailable)) {
      return <ProjectRecovery project={project} />;
    }
    return <PreviewPane />;
  };

  return (
    <div className="flex h-screen flex-col animate-view-enter">
      <TopBar
        projectTitle={project?.title}
        clerkEnabled={clerkEnabled}
      />

      {/* Desktop: side-by-side split pane */}
      <div ref={containerRef} className="hidden md:flex flex-1 overflow-hidden">
        {/* Chat pane */}
        <div style={{ width: `${ratio * 100}%` }} className="shrink-0 animate-slide-in-left">
          {selectedProjectId && (
            <ChatPane
              projectId={selectedProjectId}
              onSend={handleSend}
              isStreaming={isActive}
            />
          )}
        </div>

        {/* Resizable divider */}
        <div
          onMouseDown={onMouseDown}
          className="split-divider w-1 shrink-0"
        />

        {/* Right pane */}
        <div className="flex-1 overflow-hidden bg-[var(--bg-secondary)] animate-slide-in-right flex flex-col">
          <div className="flex-1 overflow-hidden">
            <ErrorBoundary>{renderWorkspace()}</ErrorBoundary>
          </div>
          {/* Custom Domain settings — visible when viewing the default preview workspace */}
          {selectedProjectId && activeModule === 'default' && (
            <div className="shrink-0 border-t border-[var(--border)] bg-[var(--bg-primary)]">
              <CustomDomainSettings taskId={selectedProjectId} />
            </div>
          )}
        </div>
      </div>

      {/* Mobile: stacked with toggle */}
      <div className="flex md:hidden flex-1 overflow-hidden">
        {mobilePane === 'chat' ? (
          <div className="flex-1">
            {selectedProjectId && (
              <ChatPane
                projectId={selectedProjectId}
                onSend={handleSend}
                isStreaming={isActive}
              />
            )}
          </div>
        ) : (
          <div className="flex-1 overflow-hidden bg-[var(--bg-secondary)] flex flex-col">
            <div className="flex-1 overflow-hidden">
              <ErrorBoundary>{renderWorkspace()}</ErrorBoundary>
            </div>
            {selectedProjectId && activeModule === 'default' && (
              <div className="shrink-0 border-t border-[var(--border)] bg-[var(--bg-primary)]">
                <CustomDomainSettings taskId={selectedProjectId} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
