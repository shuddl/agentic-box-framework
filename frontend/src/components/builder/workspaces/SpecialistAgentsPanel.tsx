'use client';

// Task 10: AI Agents on Demand
// Renders a panel of specialist agents the user can activate with one click.
// Each agent injects a pre-written prompt into the chat, then returns to
// the default (preview) module so the response is visible in context.
//
// Assumptions:
// - Six starter agents cover the most common solo-founder tasks.
// - Activating an agent sends its prompt as a chat message via the
//   onActivate callback — no separate API call is needed here.
// - The parent resets activeModule to 'default' after activation so the
//   user can watch the agent's response stream in the preview pane.

import { useState } from 'react';

const AGENTS = [
  {
    id: 'researcher',
    name: 'Researcher',
    description: 'Deep web research, compiles findings into structured reports',
    prompt: 'Research the market for my app — competitors, pricing, and target users',
    icon: '🔍',
  },
  {
    id: 'copywriter',
    name: 'Copywriter',
    description: 'Landing page copy, email sequences, ad creative',
    prompt: 'Write landing page copy for my app — headline, subhead, features, CTA',
    icon: '✍️',
  },
  {
    id: 'data_analyst',
    name: 'Data Analyst',
    description: 'Queries your app data, generates insights and charts',
    prompt: 'Analyze my app usage — what are the key metrics and trends?',
    icon: '📊',
  },
  {
    id: 'seo_specialist',
    name: 'SEO Specialist',
    description: 'Audits your app for SEO, generates meta tags and sitemap',
    prompt: 'Run an SEO audit of my app and generate optimized meta tags',
    icon: '🎯',
  },
  {
    id: 'growth_advisor',
    name: 'Growth Advisor',
    description: 'ICE-scored experiments, next action recommendations',
    prompt: 'What are the highest-impact growth experiments I should run this week?',
    icon: '🚀',
  },
  {
    id: 'debugger',
    name: 'Debugger',
    description: 'Diagnoses errors and fixes broken functionality',
    prompt: 'Check my app for errors and fix any broken functionality',
    icon: '🔧',
  },
];

interface SpecialistAgentsPanelProps {
  onActivate: (prompt: string) => Promise<void>;
}

export default function SpecialistAgentsPanel({ onActivate }: SpecialistAgentsPanelProps) {
  const [activating, setActivating] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-2 p-3 overflow-y-auto h-full">
      <p className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)] mb-1">
        Specialist Agents
      </p>
      {AGENTS.map(agent => (
        <button
          key={agent.id}
          disabled={!!activating}
          onClick={async () => {
            setActivating(agent.id);
            await onActivate(agent.prompt);
            setActivating(null);
          }}
          className="text-left p-3 rounded-lg border border-[var(--border)] hover:border-[var(--accent)] transition-colors group disabled:opacity-40"
        >
          <div className="flex items-center gap-2">
            <span className="text-base">{agent.icon}</span>
            <span className="text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent)]">
              {activating === agent.id ? 'Activating...' : agent.name}
            </span>
          </div>
          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
            {agent.description}
          </p>
        </button>
      ))}
    </div>
  );
}
