'use client';

import React from 'react';

const agents = [
  {
    name: 'Sam, the Social Media Manager',
    description: 'Generates a week of social media posts from your latest content.',
    status: 'available',
  },
  {
    name: 'Nancy, the Newsletter Nerd',
    description: 'Drafts a weekly newsletter summarizing your latest content.',
    status: 'planned',
  },
  {
    name: 'Gary, the Growth Hacker',
    description: 'Analyzes your website and suggests SEO improvements.',
    status: 'planned',
  },
];

export default function TeamPage() {
  return (
    <div className="p-8 text-[var(--text-primary)]">
      <header className="mb-8">
        <h1 className="font-mono text-2xl font-light tracking-[0.1em] text-[var(--text-primary)]">
          Your Digital Team
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Hire and manage your team of digital employees.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {agents.map((agent) => (
          <div
            key={agent.name}
            className="flex flex-col border-2 border-[var(--border)] bg-[var(--bg-secondary)] p-5"
          >
            <h2 className="font-mono text-sm font-semibold text-[var(--text-primary)]">
              {agent.name}
            </h2>
            <p className="mt-2 flex-grow text-sm text-[var(--text-secondary)]">
              {agent.description}
            </p>
            <div className="mt-5">
              {agent.status === 'available' ? (
                <button className="w-full border-2 border-[var(--accent)] bg-[var(--accent)] py-2 px-4 font-mono text-xs font-semibold uppercase tracking-[0.15em] text-[var(--bg-primary)] transition-opacity hover:opacity-90 active:scale-95">
                  Hire Sam
                </button>
              ) : (
                <button
                  disabled
                  className="w-full cursor-not-allowed border-2 border-[var(--border)] py-2 px-4 font-mono text-xs uppercase tracking-[0.15em] text-[var(--text-tertiary)]"
                >
                  Coming Soon
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
