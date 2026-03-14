/**
 * Jobs feature — shared types.
 *
 * Single source of truth for job queue shapes used by both
 * backend (job-queue.ts) and frontend (JobsPanel.tsx).
 */

export type JobStatus = 'pending' | 'running' | 'completed' | 'failed';

export type JobType =
  | 'build_cleanup'
  | 'cost_report'
  | 'stale_task_reaper'
  | 'email_digest';

export interface JobRow {
  id: string;
  type: string;
  userId: string;
  status: JobStatus;
  createdAt: string;
  ranAt: string | null;
  error: string | null;
}

export interface JobStats {
  pending: number;
  running: number;
  completed: number;
  failed: number;
}
