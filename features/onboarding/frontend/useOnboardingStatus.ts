/**
 * Hook to check onboarding completion status for the current user.
 *
 * Assumptions:
 * - Auth token is injected via the global authTokenProvider in api.ts.
 *   During dev, the x-user-id header is used as a fallback.
 * - Returns { loading, completed, intent, completedAt } so any component
 *   can gate first-time-user flows.
 */

import { useState, useEffect } from 'react';
import { API_BASE } from '../../../frontend/src/lib/api-base';
import type { OnboardingStatus } from '../shared/types';

export function useOnboardingStatus() {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<OnboardingStatus>({
    completed: false,
    completedAt: null,
    intent: null,
  });

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/onboarding/status`, {
          headers: { 'x-user-id': 'owner' },
        });
        if (res.ok && !cancelled) {
          const data: OnboardingStatus = await res.json();
          setStatus(data);
        }
      } catch {
        // Non-blocking -- default to not-completed
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return { loading, ...status };
}
