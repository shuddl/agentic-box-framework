'use client';

import { useStore } from '@/store';
import HomeView from '@/components/home/HomeView';
import BuilderView from '@/components/builder/BuilderView';
import { ClerkTokenBridge } from '@/components/ClerkTokenBridge';

const clerkEnabled = process.env.NEXT_PUBLIC_ENABLE_CLERK_AUTH === 'true';

export default function App() {
  const selectedProjectId = useStore((s) => s.selectedProjectId);

  return (
    <>
      {clerkEnabled && <ClerkTokenBridge />}
      {selectedProjectId ? (
        <BuilderView key={selectedProjectId} clerkEnabled={clerkEnabled} />
      ) : (
        <HomeView clerkEnabled={clerkEnabled} />
      )}
    </>
  );
}
