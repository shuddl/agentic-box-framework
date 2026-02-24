import { create } from 'zustand';
import type { Goal, HumanTask, ChatMessage, DesignPhilosophy } from './types';

interface BuilderState {
  // View state
  selectedProjectId: string | null;
  previewMode: 'preview' | 'code';
  activeTheme: DesignPhilosophy | null;

  // Projects (renamed from goals for builder framing, same data)
  projects: Goal[];

  // Chat messages per project
  messagesByProject: Record<string, ChatMessage[]>;

  // Human tasks (kept for API compat)
  humanTasks: HumanTask[];

  // Connection
  isConnected: boolean;

  // Preview
  previewUrl: string | null;
  previewLoading: boolean;

  // Actions: view
  setSelectedProject: (id: string | null) => void;
  setPreviewMode: (mode: 'preview' | 'code') => void;
  setActiveTheme: (theme: DesignPhilosophy | null) => void;

  // Actions: projects
  setProjects: (projects: Goal[]) => void;
  addProject: (project: Goal) => void;
  updateProject: (id: string, updates: Partial<Goal>) => void;
  removeProject: (id: string) => void;

  // Actions: chat messages
  addMessage: (projectId: string, message: ChatMessage) => void;
  updateMessage: (projectId: string, messageId: string, updates: Partial<ChatMessage>) => void;

  // Actions: human tasks
  setHumanTasks: (tasks: HumanTask[]) => void;
  upsertHumanTask: (task: HumanTask) => void;
  completeHumanTask: (id: string) => void;

  // Actions: connection & preview
  setConnected: (connected: boolean) => void;
  setPreviewUrl: (url: string | null) => void;
  setPreviewLoading: (loading: boolean) => void;
}

export const useStore = create<BuilderState>((set) => ({
  selectedProjectId: null,
  previewMode: 'preview',
  activeTheme: null,
  projects: [],
  messagesByProject: {},
  humanTasks: [],
  isConnected: false,
  previewUrl: null,
  previewLoading: false,

  setSelectedProject: (id) => set({ selectedProjectId: id }),
  setPreviewMode: (mode) => set({ previewMode: mode }),
  setActiveTheme: (theme) => set({ activeTheme: theme }),

  setProjects: (projects) => set({ projects }),
  addProject: (project) => set((s) => ({ projects: [project, ...s.projects] })),
  updateProject: (id, updates) =>
    set((s) => ({
      projects: s.projects.map((p) => (p.id === id ? { ...p, ...updates } : p)),
    })),
  removeProject: (id) => set((s) => ({ projects: s.projects.filter((p) => p.id !== id) })),

  addMessage: (projectId, message) =>
    set((s) => ({
      messagesByProject: {
        ...s.messagesByProject,
        [projectId]: [...(s.messagesByProject[projectId] ?? []), message],
      },
    })),

  updateMessage: (projectId, messageId, updates) =>
    set((s) => {
      const msgs = s.messagesByProject[projectId];
      if (!msgs) return s;
      return {
        messagesByProject: {
          ...s.messagesByProject,
          [projectId]: msgs.map((m) =>
            m.id === messageId ? { ...m, ...updates } : m,
          ),
        },
      };
    }),

  setHumanTasks: (tasks) => set({ humanTasks: tasks }),
  upsertHumanTask: (task) =>
    set((s) => {
      const exists = s.humanTasks.some((t) => t.id === task.id);
      return {
        humanTasks: exists
          ? s.humanTasks.map((t) => (t.id === task.id ? { ...t, ...task } : t))
          : [task, ...s.humanTasks],
      };
    }),
  completeHumanTask: (id) =>
    set((s) => ({
      humanTasks: s.humanTasks.map((t) =>
        t.id === id ? { ...t, status: 'completed' as const } : t,
      ),
    })),

  setConnected: (connected) => set({ isConnected: connected }),
  setPreviewUrl: (url) => set({ previewUrl: url }),
  setPreviewLoading: (loading) => set({ previewLoading: loading }),
}));
