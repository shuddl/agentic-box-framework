'use client';

import { useStore } from '@/store';
import HomeView from '@/components/home/HomeView';
import BuilderView from '@/components/builder/BuilderView';
import LandingPage from '@/components/landing/LandingPage';
import { ClerkTokenBridge } from '@/components/ClerkTokenBridge';
import { SignedIn, SignedOut, useAuth } from '@clerk/clerk-react';
import { useRouter } from 'next/navigation';

const clerkEnabled = process.env.NEXT_PUBLIC_ENABLE_CLERK_AUTH === 'true';

function AuthGatedApp() {
  const { isLoaded } = useAuth();
  const selectedProjectId = useStore((s) => s.selectedProjectId);
  const router = useRouter();

  if (!isLoaded) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--bg-primary,#0a0a0a)]">
        <div className="h-2.5 w-2.5 animate-pulse bg-[var(--accent,#3b82f6)]" />
      </div>
    );
  }

  return (
    <>
      <ClerkTokenBridge />
      <SignedIn>
        {selectedProjectId ? (
          <BuilderView key={selectedProjectId} clerkEnabled={true} />
        ) : (
          <HomeView clerkEnabled={true} />
        )}
      </SignedIn>
      <SignedOut>
        {/* Public marketing landing page — signed-out users see this first */}
        <LandingPage onGetStarted={() => router.push('/sign-in')} />
      </SignedOut>
    </>
  );
}

export default function App() {
  const selectedProjectId = useStore((s) => s.selectedProjectId);

  if (!clerkEnabled) {
    return (
      <>
        {selectedProjectId ? (
          <BuilderView key={selectedProjectId} clerkEnabled={false} />
        ) : (
          <HomeView clerkEnabled={false} />
        )}
      </>
    );
  }

  return <AuthGatedApp />;
}
