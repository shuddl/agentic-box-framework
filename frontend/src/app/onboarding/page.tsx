'use client';

import { Suspense } from 'react';
import OnboardingWizard from '@/components/onboarding/OnboardingWizard';

/**
 * /onboarding — first-run experience.
 *
 * Wrapped in Suspense because OnboardingWizard uses useSearchParams(),
 * which requires a Suspense boundary in the Next.js 14 App Router.
 */
function OnboardingFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a]">
      <div className="h-2.5 w-2.5 animate-pulse bg-[#22c55e]" />
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<OnboardingFallback />}>
      <OnboardingWizard />
    </Suspense>
  );
}
