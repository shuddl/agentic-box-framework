'use client';

import { Fragment, type ReactNode } from 'react';
import { PHASE_CONTRACTS, type FounderPhase, type ModuleKey } from './phase-contracts';

export type DashboardModule = {
  key: ModuleKey;
  renderModule: () => ReactNode;
};

export function ModuleRenderer({ phase, modules }: { phase: FounderPhase; modules: DashboardModule[] }) {
  const contract = PHASE_CONTRACTS[phase];

  const renderModule = (module: DashboardModule) => <Fragment key={module.key}>{module.renderModule()}</Fragment>;

  return <>{modules.filter((m) => contract.visibleModules.includes(m.key)).map(renderModule)}</>;
}

export function isModuleLocked(phase: FounderPhase, key: ModuleKey): boolean {
  return PHASE_CONTRACTS[phase].lockedModules.includes(key);
}
