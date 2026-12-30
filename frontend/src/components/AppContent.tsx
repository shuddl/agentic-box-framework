'use client';

import { useStore } from '@/store';
import HomeView from '@/components/home/HomeView';
import BuilderView from '@/components/builder/BuilderView';

export default function AppContent() {
  const selectedProjectId = useStore((s) => s.selectedProjectId);

  return selectedProjectId ? (
    <BuilderView key={selectedProjectId} />
  ) : (
    <HomeView />
  );
}
