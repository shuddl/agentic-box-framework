export function generateShareToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashViewer(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function isExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt) < new Date();
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

export function detectForwarded(
  viewerHash: string,
  originalViewerHash: string,
  timeSinceFirstAccessMs: number
): boolean {
  if (constantTimeEqual(viewerHash, originalViewerHash)) return false;
  return timeSinceFirstAccessMs < 5 * 60 * 1000;
}

export interface CreateShareLinkInput {
  taskId: string;
  deliverableId?: string;
  module: 'presentation' | 'prd' | 'growth' | 'operate';
  requireEmail?: boolean;
  verifyEmail?: boolean;
  watermark?: boolean;
  downloadable?: boolean;
  expiresAt?: string;
  userId: string;
}

export interface ShareLinkRow {
  id: string;
  task_id: string;
  deliverable_id: string | null;
  token: string;
  module: string;
  require_email: number;
  verify_email: number;
  watermark: number;
  downloadable: number;
  expires_at: string | null;
  created_by_user_id: string;
  created_at: string;
}
