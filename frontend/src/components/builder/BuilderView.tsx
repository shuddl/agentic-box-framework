'use client';

import { useCallback } from 'react';
import { useStore } from '@/store';
import { useSplitPane } from '@/hooks/useSplitPane';
import { useStreamToChat } from '@/hooks/useStreamToChat';
import { createGoalComment } from '@/lib/api';
import TopBar from './TopBar';
import ChatPane from './ChatPane';
import PreviewPane from './PreviewPane';
import DeckWorkspace from './workspaces/DeckWorkspace';
import PrdWorkspace from './workspaces/PrdWorkspace';
import GrowthWorkspace from './workspaces/GrowthWorkspace';
import OperateWorkspace from './workspaces/OperateWorkspace';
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
  const project = projects.find((p) => p.id === selectedProjectId);

  const { ratio, containerRef, onMouseDown } = useSplitPane();

  // Attach SSE stream
  useStreamToChat(selectedProjectId);

  const isActive = project && !['completed', 'failed'].includes(project.status);

  const handleSend = useCallback(
    async (message: string) => {
      if (!selectedProjectId) return;

      // Add user message to chat
      addMessage(selectedProjectId, {
        id: `user_${Date.now()}`,
        projectId: selectedProjectId,
        type: 'user',
        content: message,
        timestamp: new Date().toISOString(),
      });

      // Send as comment to the backend (queued for next checkpoint or applied immediately)
      try {
        await createGoalComment(selectedProjectId, message, 'note');
      } catch {
        // Comment failed but user message still shows
      }
    },
    [selectedProjectId, addMessage],
  );

  const handleSlideAction = useCallback(
    (slideIndex: number, action: string) => {
      if (!selectedProjectId) return;
      // Send slide action as a comment so the backend can process it
      const message = `[slide-action] slide=${slideIndex} action=${action}`;
      createGoalComment(selectedProjectId, message, 'change_request').catch(() => {
        // Action failed silently; user can retry
      });
    },
    [selectedProjectId],
  );

  const renderWorkspace = () => {
    if (activeModule === 'pitch_deck' && deckSlides.length > 0) {
      return <DeckWorkspace slides={deckSlides} onSlideAction={handleSlideAction} />;
    }
    if (activeModule === 'prd_studio') {
      return <PrdWorkspace prdMarkdown="" taskId={selectedProjectId!} evaluatorScores={{}} />;
    }
    if (activeModule === 'growth_lab') {
      return <GrowthWorkspace funnelStages={[]} biggestDropOff="" experiments={[]} onLogResult={() => {}} />;
    }
    if (activeModule === 'deploy_operate') {
      return <OperateWorkspace taskId={selectedProjectId!} slos={[]} checklist={[]} playbooks={[]} />;
    }
    return <PreviewPane />;
  };

  return (
    <div className="flex h-screen flex-col animate-view-enter">
      <TopBar
        projectTitle={project?.title}
        clerkEnabled={clerkEnabled}
      />

      <div ref={containerRef} className="flex flex-1 overflow-hidden">
        {/* Chat pane */}
        <div style={{ width: `${ratio * 100}%` }} className="shrink-0">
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

        {/* Right pane — routes by module */}
        <div className="flex-1 overflow-hidden bg-[var(--bg-secondary)]">
          {renderWorkspace()}
        </div>
      </div>
    </div>
  );
}
