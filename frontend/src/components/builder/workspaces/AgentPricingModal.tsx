'use client';

import { useState } from 'react';
import type { AgentPlanType } from '@/lib/api';

/**
 * AgentPricingModal — shown before activating an automation agent.
 * User picks Lite / Standard / Power tier, then clicks Activate.
 *
 * Assumption: Payment is handled by the backend via Stripe SubscriptionItems.
 * No Stripe.js needed here — billing is managed server-side.
 */

interface Plan {
  id: AgentPlanType;
  label: string;
  priceCents: number;
  runsPerDay: number;
  llmAllowed: boolean;
  description: string;
}

const PLANS: Plan[] = [
  { id: 'agent_lite', label: 'Lite', priceCents: 300, runsPerDay: 24, llmAllowed: false, description: 'Simple automations without AI reasoning.' },
  { id: 'agent_standard', label: 'Standard', priceCents: 500, runsPerDay: 48, llmAllowed: true, description: 'AI reasoning steps allowed. Best for most use cases.' },
  { id: 'agent_power', label: 'Power', priceCents: 900, runsPerDay: 200, llmAllowed: true, description: 'High-frequency agents with all step types.' },
];

interface AgentPricingModalProps {
  isOpen: boolean;
  jobId: string;
  onClose: () => void;
  onActivate: (jobId: string, planType: AgentPlanType) => void;
}

export function AgentPricingModal({ isOpen, jobId, onClose, onActivate }: AgentPricingModalProps) {
  const [selected, setSelected] = useState<AgentPlanType>('agent_standard');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
      <div className="bg-[#111] border border-[#333] rounded-xl p-6 max-w-lg w-full mx-4">
        <div className="flex items-start justify-between mb-5">
          <h2 className="text-white font-mono text-base font-semibold">Activate Agent</h2>
          <button onClick={onClose} className="text-[#666] hover:text-white transition-colors text-lg leading-none">×</button>
        </div>

        <div className="space-y-3 mb-6">
          {PLANS.map((plan) => (
            <button
              key={plan.id}
              data-selected={selected === plan.id}
              onClick={() => setSelected(plan.id)}
              className={`w-full text-left p-4 rounded-lg border transition-all ${
                selected === plan.id
                  ? 'border-[#22c55e] bg-[#22c55e]/10'
                  : 'border-[#333] hover:border-[#555]'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className={`font-mono font-semibold text-sm ${selected === plan.id ? 'text-[#22c55e]' : 'text-white'}`}>
                  {plan.label}
                </span>
                <span className="font-mono text-sm text-white">
                  ${(plan.priceCents / 100).toFixed(0)}/mo per agent
                </span>
              </div>
              <div className="text-[#888] text-xs">{plan.description}</div>
              <div className="text-[#666] text-xs mt-1">
                {plan.runsPerDay} runs/day · {plan.llmAllowed ? 'AI steps ✓' : 'No AI steps'}
              </div>
            </button>
          ))}
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => onActivate(jobId, selected)}
            className="flex-1 bg-[#22c55e] hover:bg-[#16a34a] text-black font-mono text-sm font-semibold py-2 px-4 rounded-lg transition-colors"
          >
            Activate — ${PLANS.find(p => p.id === selected)!.priceCents / 100}/mo per agent
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 text-[#666] hover:text-white font-mono text-sm transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
