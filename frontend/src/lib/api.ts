const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8787';
const USER_ID = 'owner'; // Single-user — you

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'x-user-id': USER_ID,
      ...options.headers,
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

export interface CreateGoalResponse {
  id: string;
  status: string;
  message: string;
}

export async function createGoal(instruction: string, title?: string): Promise<CreateGoalResponse> {
  return request<CreateGoalResponse>('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({ instruction, title: title || instruction.slice(0, 50) }),
  });
}

export interface GoalListItem {
  id: string;
  title: string;
  status: string;
  currentStep: number | null;
  totalSteps: number | null;
  artifacts: Array<{ id: string; filename: string }>;
  tokensUsed: number | null;
  createdAt: string;
  completedAt: string | null;
}

export async function listGoals(limit = 50): Promise<{ tasks: GoalListItem[] }> {
  return request(`/api/tasks?limit=${limit}`);
}

export async function getGoal(id: string) {
  return request(`/api/tasks/${id}`);
}

export async function cancelGoal(id: string) {
  return request(`/api/tasks/${id}`, { method: 'DELETE' });
}

export function streamGoal(
  goalId: string,
  handlers: {
    onStatus?: (data: { status: string; message?: string }) => void;
    onPlan?: (data: { plan: { steps: Array<{ description: string; action: string }> } }) => void;
    onStep?: (data: { stepNumber: number; action: string; status: string; description: string }) => void;
    onOutput?: (data: { content: string }) => void;
    onArtifact?: (data: { id: string; filename: string; size: number }) => void;
    onComplete?: (data: { status: string; totalTokens: number; duration: number }) => void;
    onError?: (data: { error: string }) => void;
  }
): () => void {
  const es = new EventSource(`${API_BASE}/api/tasks/${goalId}/stream`);

  es.addEventListener('status', (e) => handlers.onStatus?.(JSON.parse(e.data)));
  es.addEventListener('plan', (e) => handlers.onPlan?.(JSON.parse(e.data)));
  es.addEventListener('step', (e) => handlers.onStep?.(JSON.parse(e.data)));
  es.addEventListener('output', (e) => handlers.onOutput?.(JSON.parse(e.data)));
  es.addEventListener('artifact', (e) => handlers.onArtifact?.(JSON.parse(e.data)));
  es.addEventListener('complete', (e) => {
    handlers.onComplete?.(JSON.parse(e.data));
    es.close();
  });
  es.addEventListener('error', (e) => {
    if (e instanceof MessageEvent) {
      handlers.onError?.(JSON.parse(e.data));
    }
    es.close();
  });

  return () => es.close();
}
