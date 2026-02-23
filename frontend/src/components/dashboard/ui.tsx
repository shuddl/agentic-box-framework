'use client';

import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';

export function PageShell({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`h-screen overflow-hidden p-3 md:p-4 ${className}`}>{children}</div>;
}

export function Card({ children, className = '', strong = false, ...props }: HTMLAttributes<HTMLDivElement> & { strong?: boolean }) {
  return (
    <div
      className={`${strong ? 'panel-strong surface-glow' : 'panel'} rounded-xl p-3 md:p-4 ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function SectionHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-start justify-between gap-2">
      <div>
        <h2 className="display-face text-lg text-[var(--foreground)]">{title}</h2>
        {subtitle ? <p className="text-xs text-[var(--foreground-soft)] mt-0.5">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-1.5">{actions}</div> : null}
    </div>
  );
}

export function Metric({
  label,
  value,
  detail,
  empty,
}: {
  label: string;
  value: string | number;
  detail?: string;
  empty?: boolean;
}) {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
      <p className="mono-face text-[10px] uppercase tracking-[0.08em] text-[var(--muted-foreground)]">{label}</p>
      {empty ? (
        <p className="text-xs text-[var(--muted-foreground)] mt-1">No activity yet</p>
      ) : (
        <p className="display-face text-xl leading-none mt-1 text-[var(--foreground)]">{value}</p>
      )}
      {detail ? <p className="text-[10px] text-[var(--muted-foreground)] mt-1">{detail}</p> : null}
    </div>
  );
}

export function PrimaryButton({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={`px-4 py-1.5 text-xs font-medium rounded-full border border-[var(--accent)] text-[var(--foreground)] hover:bg-[var(--surface-strong)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${className}`}
      {...props}
    />
  );
}

export function SecondaryButton({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={`px-3 py-1.5 text-xs rounded-full border border-[var(--border)] text-[var(--foreground-soft)] hover:text-[var(--foreground)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${className}`}
      {...props}
    />
  );
}

export type TabItem = { key: string; label: string };

export function Tabs({
  tabs,
  value,
  onChange,
  ariaLabel = 'Workspace tab',
}: {
  tabs: TabItem[];
  value: string;
  onChange: (key: string) => void;
  ariaLabel?: string;
}) {
  return (
    <div>
      <label className="sr-only" htmlFor="workspace-tab-select">
        {ariaLabel}
      </label>
      <select
        id="workspace-tab-select"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full sm:hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--foreground)]"
      >
        {tabs.map((tab) => (
          <option key={tab.key} value={tab.key}>
            {tab.label}
          </option>
        ))}
      </select>

      <div className="hidden sm:flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1">
        {tabs.map((tab) => {
          const active = tab.key === value;
          return (
            <button
              key={tab.key}
              onClick={() => onChange(tab.key)}
              className={`rounded-md px-3 py-1.5 text-xs transition-colors ${
                active
                  ? 'bg-[var(--surface-strong)] text-[var(--foreground)] border border-[var(--accent)]/30'
                  : 'text-[var(--muted-foreground)] border border-transparent hover:text-[var(--foreground)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 text-center">
      <p className="display-face text-lg text-[var(--foreground)]">{title}</p>
      <p className="text-xs text-[var(--muted-foreground)] mt-1">{description}</p>
      {actionLabel && onAction ? (
        <PrimaryButton className="mt-3" onClick={onAction}>
          {actionLabel}
        </PrimaryButton>
      ) : null}
    </div>
  );
}

export type TimelineItem = {
  id: string;
  title: string;
  summary: string;
  detail?: ReactNode;
  status?: 'done' | 'active' | 'upcoming';
  defaultOpen?: boolean;
};

const TIMELINE_TONE: Record<NonNullable<TimelineItem['status']>, string> = {
  done: 'bg-[var(--ok)]/80',
  active: 'bg-[var(--accent)]',
  upcoming: 'bg-[var(--border)]',
};

export function Timeline({ items, className = '' }: { items: TimelineItem[]; className?: string }) {
  return (
    <div className={`space-y-2 ${className}`}>
      {items.map((item) => {
        const tone = TIMELINE_TONE[item.status || 'upcoming'];
        return (
          <details
            key={item.id}
            open={item.defaultOpen}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] overflow-hidden"
          >
            <summary className="list-none cursor-pointer px-3 py-2">
              <div className="flex items-start gap-2">
                <span className={`mt-1 h-2 w-2 rounded-full ${tone}`} />
                <div className="min-w-0">
                  <p className="text-xs text-[var(--foreground)]">{item.title}</p>
                  <p className="text-[10px] text-[var(--muted-foreground)]">{item.summary}</p>
                </div>
              </div>
            </summary>
            {item.detail ? <div className="px-3 pb-3 text-[10px] text-[var(--foreground-soft)]">{item.detail}</div> : null}
          </details>
        );
      })}
    </div>
  );
}
