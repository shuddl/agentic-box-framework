import { create } from 'zustand';
import type { Goal, HumanTask, ActivityEvent } from './types';

interface AgentBoxState {
  goals: Goal[];
  humanTasks: HumanTask[];
  activity: ActivityEvent[];
  isConnected: boolean;

  setGoals: (goals: Goal[]) => void;
  addGoal: (goal: Goal) => void;
  updateGoal: (id: string, updates: Partial<Goal>) => void;
  removeGoal: (id: string) => void;

  setHumanTasks: (tasks: HumanTask[]) => void;
  upsertHumanTask: (task: HumanTask) => void;
  addHumanTask: (task: HumanTask) => void;
  completeHumanTask: (id: string) => void;

  addActivity: (event: ActivityEvent) => void;
  setConnected: (connected: boolean) => void;
}

export const useStore = create<AgentBoxState>((set) => ({
  goals: [],
  humanTasks: [],
  activity: [],
  isConnected: false,

  setGoals: (goals) => set({ goals }),

  addGoal: (goal) => set((state) => ({ goals: [goal, ...state.goals] })),

  updateGoal: (id, updates) =>
    set((state) => ({
      goals: state.goals.map((g) => (g.id === id ? { ...g, ...updates } : g)),
    })),

  removeGoal: (id) => set((state) => ({ goals: state.goals.filter((g) => g.id !== id) })),

  setHumanTasks: (tasks) => set({ humanTasks: tasks }),

  upsertHumanTask: (task) =>
    set((state) => {
      const exists = state.humanTasks.some((t) => t.id === task.id);
      return {
        humanTasks: exists
          ? state.humanTasks.map((t) => (t.id === task.id ? { ...t, ...task } : t))
          : [task, ...state.humanTasks],
      };
    }),

  addHumanTask: (task) => set((state) => ({ humanTasks: [task, ...state.humanTasks] })),

  completeHumanTask: (id) =>
    set((state) => ({
      humanTasks: state.humanTasks.map((t) => (t.id === id ? { ...t, status: 'completed' as const } : t)),
    })),

  addActivity: (event) =>
    set((state) => ({
      activity: [event, ...state.activity].slice(0, 200),
    })),

  setConnected: (connected) => set({ isConnected: connected }),
}));
