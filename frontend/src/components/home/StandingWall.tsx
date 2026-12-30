'use client';

import { useState } from 'react';
import { runFactoryGate, type FactoryProductRow, type FactoryStanding } from '@/lib/api';
import { useStore } from '@/store';

interface StandingWallProps {
  standing: FactoryStanding | null;
  error: string | null;
  loading: boolean;
  onGateRan?: () => void;
}

function money(cents: number | null): string {
  if (cents === null) return 'Not recorded';
  return `$${(cents / 100).toFixed(2)}`;
}

function ProductRow({ product, onGateRan }: { product: FactoryProductRow; onGateRan?: () => void }) {
  const setSelectedProject = useStore((s) => s.setSelectedProject);
  const setPreviewUrl = useStore((s) => s.setPreviewUrl);
  const [running, setRunning] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const failedChecks = (product.gateChecks || []).filter((item) => item.result === 'fail');

  return (
    <div className="border-b border-[var(--border)] transition-colors hover:bg-[var(--surface-hover)]">
    <button
      type="button"
      onClick={() => {
        setSelectedProject(product.id);
        if (product.previewUrl) setPreviewUrl(product.previewUrl);
      }}
      className="grid w-full grid-cols-1 gap-2 px-4 py-3 text-left md:grid-cols-[minmax(0,1.6fr)_6.5rem_9.5rem_minmax(0,1.4fr)]"
    >
      <span className="min-w-0">
        <span className="block font-mono text-[12px] leading-relaxed text-[var(--text-primary)]">{product.title}</span>
        <span className="mt-1 block font-mono text-[10px] leading-relaxed text-[var(--text-secondary)]">{product.standing}</span>
        {failedChecks.length > 0 && (
          <span className="mt-1 block font-mono text-[10px] leading-relaxed text-[var(--error)]">
            Failed: {failedChecks.map((item) => item.name).join(', ')}
          </span>
        )}
      </span>
      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
        {product.stage}
        <span className="mt-1 block normal-case tracking-normal text-[var(--text-secondary)]">{product.health}</span>
      </span>
      <span className="whitespace-nowrap font-mono text-[10px] text-[var(--text-secondary)]">
        Cost {money(product.costCents)}
        <span className="mt-1 block text-[var(--text-tertiary)]">Revenue {money(product.revenueCents)}</span>
      </span>
      <span className="font-mono text-[10px] leading-relaxed text-[var(--text-secondary)]">
        {product.nextAction}
        <span className="mt-1 block uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
          {product.owner === 'human' ? 'Needs a human' : 'Factory'}
        </span>
      </span>
    </button>
    <div className="flex items-center justify-between gap-3 px-4 pb-3">
      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
        Gate {product.gate}
      </span>
      <button
        type="button"
        disabled={running}
        onClick={async () => {
          setRunning(true);
          setGateError(null);
          try {
            await runFactoryGate(product.id);
            onGateRan?.();
          } catch (err: unknown) {
            setGateError(err instanceof Error ? err.message : 'Gate run failed');
          } finally {
            setRunning(false);
          }
        }}
        className="border border-[var(--border-strong)] px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-primary)] disabled:opacity-40"
      >
        {running ? 'Running gate' : 'Run gate'}
      </button>
    </div>
    {gateError && (
      <p className="px-4 pb-3 font-mono text-[10px] text-[var(--error)]">{gateError}</p>
    )}
    </div>
  );
}

function Band({ title, products, empty, onGateRan }: { title: string; products: FactoryProductRow[]; empty: string; onGateRan?: () => void }) {
  return (
    <section className="border border-[var(--border)] bg-[var(--bg-secondary)]">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--text-primary)]">{title}</h2>
        <span className="font-mono text-[10px] text-[var(--text-tertiary)]">{products.length}</span>
      </div>
      {products.length === 0 ? (
        <p className="px-4 py-3 font-mono text-[10px] text-[var(--text-tertiary)]">{empty}</p>
      ) : (
        products.map((product) => <ProductRow key={product.id} product={product} onGateRan={onGateRan} />)
      )}
    </section>
  );
}

export default function StandingWall({ standing, error, loading, onGateRan }: StandingWallProps) {
  if (loading) {
    return (
      <section className="relative z-10 mt-12 w-full max-w-5xl">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--text-tertiary)]">Loading standing</p>
      </section>
    );
  }

  if (error || !standing) {
    return (
      <section className="relative z-10 mt-12 w-full max-w-5xl border border-[var(--error)] px-4 py-3">
        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--error)]">
          {error || 'Standing is unavailable.'}
        </p>
      </section>
    );
  }

  const releasing = standing.products.filter((product) => product.band === 'releasing');
  const live = standing.products.filter((product) => product.band === 'live');
  const closed = standing.products.filter((product) => product.band === 'closed' || product.stage === 'kill');

  return (
    <section className="relative z-10 mt-12 flex w-full max-w-5xl flex-col gap-4 pb-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--accent)]">Standing wall</p>
          <h2 className="mt-1 font-mono text-xl text-[var(--text-primary)]">
            {standing.releasesToday} of {standing.releaseTarget} gated releases today
          </h2>
          <p className="mt-1 font-mono text-[10px] text-[var(--text-tertiary)]">
            {standing.day} · {standing.timeZone}
          </p>
        </div>
        <p className="max-w-md font-mono text-[10px] leading-relaxed text-[var(--text-secondary)]">
          {standing.platform.standing}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {standing.slots.map((slot) => (
          <div key={slot.id} className="border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-primary)]">
                Slot {slot.id} · {slot.label}
              </span>
              <span className="font-mono text-[10px] text-[var(--text-tertiary)]">By {slot.deadline}</span>
            </div>
            <p className="mt-2 font-mono text-[11px] leading-relaxed text-[var(--text-secondary)]">{slot.standing}</p>
          </div>
        ))}
      </div>

      <Band title="Needs a human" products={standing.humanQueue} empty="No decision is waiting." onGateRan={onGateRan} />
      <Band title="In progress" products={releasing} empty="No product is in a build stage." onGateRan={onGateRan} />
      <Band title="Live products" products={live} empty="No completed product has a preview yet." onGateRan={onGateRan} />
      <Band title="Failed" products={closed} empty="No failed product is on the wall." onGateRan={onGateRan} />
    </section>
  );
}
