export type GoalStatus = 'queued' | 'planning' | 'building' | 'deploying' | 'growing' | 'operating' | 'completed' | 'failed' | 'paused';
export type GoalType = 'build' | 'grow' | 'operate' | 'custom';

export interface Goal {
  id: string;
  title: string;
  description: string;
  type: GoalType;
  status: GoalStatus;
  progress: number; // 0-100
  currentStep: string;
  previewUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export type HumanTaskPriority = 'critical' | 'high' | 'medium' | 'low';
export type HumanTaskStatus = 'pending' | 'completed';

export interface HumanTask {
  id: string;
  goalId: string;
  goalTitle: string;
  task: string;
  reason: string;
  context: string;
  afterCompletion: string;
  priority: HumanTaskPriority;
  timeSensitive: boolean;
  status: HumanTaskStatus;
  createdAt: string;
}

export type ActivityType = 'info' | 'success' | 'warning' | 'error' | 'step';

export interface ActivityEvent {
  id: string;
  goalId?: string;
  goalTitle?: string;
  type: ActivityType;
  message: string;
  detail?: string;
  timestamp: string;
}
