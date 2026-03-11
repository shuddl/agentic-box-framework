import { create } from 'zustand';
import type { Goal, HumanTask, ChatMessage, DesignPhilosophy, ConsultantState, OperateData, GrowthData } from './types';
import type { SlideSpec } from '@/types/presentation-types';

// Re-export as DeckSlideSpec for backward compat with existing consumers
export type DeckSlideSpec = SlideSpec;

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
  deckLintResults: { warnings: string[]; fixesApplied: string[]; requiresInput: boolean } | null;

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
  setDeckLintResults: (results: { warnings: string[]; fixesApplied: string[]; requiresInput: boolean } | null) => void;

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
  deckLintResults: null,
  operateData: null,
  growthData: null,

  setHydrated: (hydrated) => set({ hydrated }),

  setSelectedProject: (id) =>
    set((state) => {
      // If selecting the same project, keep existing state
      if (id === state.selectedProjectId) return {};
      // If the project has a stored previewUrl (from list API), use it
      const project = state.projects.find((p) => p.id === id);
      return {
        selectedProjectId: id,
        previewUrl: project?.previewUrl ?? null,
        previewLoading: !!project?.previewUrl,
        buildVersion: null,
        // Reset workspace when switching to a different project
        activeModule: 'default',
      };
    }),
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
    set((s) => {
      const slides = [...s.deckSlides];
      if (index < slides.length) {
        slides[index] = { ...slides[index], ...partial };
      } else {
        // Pad with empty slots then set — fixes accumulation bug where
        // slides arrive out of order or append beyond current length.
        while (slides.length <= index) {
          slides.push({
            index: slides.length,
            slideType: 'title',
            headline: '',
            bullets: [],
            visualSlot: '',
            speakerNotes: '',
            citations: [],
            lintStatus: 'pass' as const,
            lintIssues: [],
          });
        }
        slides[index] = { ...partial } as DeckSlideSpec;
      }
      return { deckSlides: slides };
    }),

  setDeckLintResults: (results) => set({ deckLintResults: results }),
  setOperateData: (data) => set({ operateData: data }),
  setGrowthData: (data) => set({ growthData: data }),
}));
