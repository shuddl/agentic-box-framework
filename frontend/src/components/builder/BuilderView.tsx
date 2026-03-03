'use client';

import { useCallback } from 'react';
import { useStore } from '@/store';
import { useSplitPane } from '@/hooks/useSplitPane';
import { useStreamToChat } from '@/hooks/useStreamToChat';
import { createGoalComment, sendIntakeAction } from '@/lib/api';
import TopBar from './TopBar';
import ChatPane from './ChatPane';
import PreviewPane from './PreviewPane';
import DeckWorkspace from './workspaces/DeckWorkspace';
import PrdWorkspace from './workspaces/PrdWorkspace';
import GrowthWorkspace from './workspaces/GrowthWorkspace';
import OperateWorkspace from './workspaces/OperateWorkspace';
import ImageGenerator from './workspaces/ImageGenerator';
import CustomDomainSettings from './CustomDomainSettings';
import type { ChatMessage } from '@/types';

interface BuilderViewProps {
  clerkEnabled: boolean;
}

export default function BuilderView({ clerkEnabled }: BuilderViewProps) {
  const selectedProjectId = useStore((s) => s.selectedProjectId);
  const projects = useStore((s) => s.projects);
  const addMessage = useStore((s) => s.addMessage);
  const activeModule = useStore((s) => s.activeModule);
  const deckSlides = useStore((s) => s.deckSlides);
  const mobilePane = useStore((s) => s.mobilePane);
  const project = projects.find((p) => p.id === selectedProjectId);

  const { ratio, containerRef, onMouseDown } = useSplitPane();

  useStreamToChat(selectedProjectId);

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
        try {
          await createGoalComment(selectedProjectId, message, 'note');
        } catch {
          // Comment failed but user message still shows
        }
      }
    },
    [selectedProjectId, addMessage, project?.status],
  );

  const handleSlideAction = useCallback(
    (slideIndex: number, action: string) => {
      if (!selectedProjectId) return;
      const message = `[slide-action] slide=${slideIndex} action=${action}`;
      createGoalComment(selectedProjectId, message, 'change_request').catch(() => {});
    },
    [selectedProjectId],
  );

  const renderWorkspace = () => {
    if (activeModule === 'pitch_deck' && deckSlides.length > 0) {
      return <DeckWorkspace slides={deckSlides} onSlideAction={handleSlideAction} />;
    }
    if (activeModule === 'prd_studio' && selectedProjectId) {
      return <PrdWorkspace prdMarkdown="" taskId={selectedProjectId} evaluatorScores={{}} />;
    }
    if (activeModule === 'growth_lab' && selectedProjectId) {
      return <GrowthWorkspace taskId={selectedProjectId} funnelStages={[]} biggestDropOff="" experiments={[]} onLogResult={() => {}} />;
    }
    if (activeModule === 'deploy_operate' && selectedProjectId) {
      return <OperateWorkspace taskId={selectedProjectId} slos={[]} checklist={[]} playbooks={[]} />;
    }
    if (activeModule === 'image_generator') {
      return <ImageGenerator />;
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
            {renderWorkspace()}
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
              {renderWorkspace()}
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
