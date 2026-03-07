import { create } from 'zustand';
import type { Goal, HumanTask, ChatMessage, DesignPhilosophy, ConsultantState, OperateData, GrowthData } from './types';

export interface DeckSlideSpec {
  index: number;
  slideType: string;
  headline: string;
  bullets: string[];
  visualSlot: string;
  speakerNotes: string;
  citations: Array<{ claim: string; source: string; url: string }>;
  lintStatus: 'pass' | 'warn' | 'needs_work';
  lintIssues: string[];
}

export type ActiveModule = 'default' | 'pitch_deck' | 'prd_studio' | 'growth_lab' | 'deploy_operate' | 'image_generator' | 'agents' | 'control_panel';

interface BuilderState {
  // Hydration state — false until loadProjects() has resolved
  hydrated: boolean;

  // View state
  selectedProjectId: string | null;
  previewMode: 'preview' | 'code';
  mobilePane: 'chat' | 'preview';
  activeTheme: DesignPhilosophy | null;
  activeModule: ActiveModule;

  // Deck workspace
  deckSlides: DeckSlideSpec[];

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
  buildVersion: number | null;

  // Consultant discovery state
  consultantState: ConsultantState | null;

  // Operate workspace data
  operateData: OperateData | null;

  // Growth workspace data
  growthData: GrowthData | null;

  // Actions: hydration
  setHydrated: (hydrated: boolean) => void;

  // Actions: view
  setSelectedProject: (id: string | null) => void;
  setPreviewMode: (mode: 'preview' | 'code') => void;
  setMobilePane: (pane: 'chat' | 'preview') => void;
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
  setBuildVersion: (v: number | null) => void;
  setConsultantState: (state: ConsultantState | null) => void;

  // Actions: deck workspace
  setActiveModule: (module: ActiveModule) => void;
  setDeckSlides: (slides: DeckSlideSpec[]) => void;
  updateDeckSlide: (index: number, slide: Partial<DeckSlideSpec>) => void;

  // Actions: operate & growth workspace data
  setOperateData: (data: OperateData) => void;
  setGrowthData: (data: GrowthData) => void;
}

export const useStore = create<BuilderState>((set) => ({
  hydrated: false,
  selectedProjectId: null,
  previewMode: 'preview',
  mobilePane: 'chat',
  activeTheme: null,
  activeModule: 'default',
  projects: [],
  messagesByProject: {},
  humanTasks: [],
  isConnected: false,
  previewUrl: null,
  previewLoading: false,
  buildVersion: null,
  consultantState: null,
  deckSlides: [],
  operateData: null,
  growthData: null,

  setHydrated: (hydrated) => set({ hydrated }),

  setSelectedProject: (id) =>
    set((state) => ({
      selectedProjectId: id,
      previewUrl: null,
      previewLoading: false,
      buildVersion: null,
      // Reset workspace when switching to a different project — prevents showing
      // the wrong workspace (e.g., DeckWorkspace) when navigating between projects.
      activeModule: id !== state.selectedProjectId ? 'default' : state.activeModule,
    })),
  setPreviewMode: (mode) => set({ previewMode: mode }),
  setMobilePane: (pane) => set({ mobilePane: pane }),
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
  setBuildVersion: (v) => set({ buildVersion: v }),
  setConsultantState: (state) => set({ consultantState: state }),

  setActiveModule: (module) => set({ activeModule: module }),
  setDeckSlides: (slides) => set({ deckSlides: slides }),
  updateDeckSlide: (index, partial) =>
    set((s) => ({
      deckSlides: s.deckSlides.map((slide, i) =>
        i === index ? { ...slide, ...partial } : slide,
      ),
    })),

  setOperateData: (data) => set({ operateData: data }),
  setGrowthData: (data) => set({ growthData: data }),
}));
