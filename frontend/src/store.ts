import { create } from 'zustand';
import type { Goal, HumanTask, ActivityEvent } from './types';

interface AgentBoxState {
  goals: Goal[];
  humanTasks: HumanTask[];
  activity: ActivityEvent[];
  isConnected: boolean;

  addGoal: (goal: Goal) => void;
  updateGoal: (id: string, updates: Partial<Goal>) => void;
  removeGoal: (id: string) => void;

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

  addGoal: (goal) =>
    set((state) => ({ goals: [goal, ...state.goals] })),

  updateGoal: (id, updates) =>
    set((state) => ({
      goals: state.goals.map((g) => (g.id === id ? { ...g, ...updates } : g)),
    })),

  removeGoal: (id) =>
    set((state) => ({ goals: state.goals.filter((g) => g.id !== id) })),

  addHumanTask: (task) =>
    set((state) => ({ humanTasks: [task, ...state.humanTasks] })),

  completeHumanTask: (id) =>
    set((state) => ({
      humanTasks: state.humanTasks.map((t) =>
        t.id === id ? { ...t, status: 'completed' as const } : t
      ),
    })),

  addActivity: (event) =>
    set((state) => ({
      activity: [event, ...state.activity].slice(0, 200),
    })),

  setConnected: (connected) => set({ isConnected: connected }),
}));
