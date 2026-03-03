'use client';

import { useStore } from '@/store';
import { sendIntakeAction } from '@/lib/api';

interface IntakeChipsProps {
  projectId: string;
  onChipSelect: (text: string, autoSend: boolean) => void;
}

const HIGH_DEMAND_VERTICALS = [
  "Track freight shipments and carrier performance",
  "Automate client invoicing and collections",
  "Build a CRM for field service teams",
  "Manage subcontractor bids and change orders",
  "Automate lead follow-up sequences",
  "Internal ops dashboard for my team",
];

const DOMAIN_CHIPS: Record<string, string[]> = {
  freight: ["LTL automation", "Carrier CRM", "Margin analytics", "Load board", "Executive reporting"],
  invoicing: ["Auto-send on trigger", "Payment reminders", "QuickBooks sync", "Aging report"],
  crm: ["Pipeline view", "Contact enrichment", "Follow-up sequences", "Deal scoring"],
  construction: ["Bid management", "Change order tracking", "Subcontractor portal", "Job cost report"],
  logistics: ["Route optimization", "Driver tracking", "Dispatch board", "Delivery confirmation"],
  operations: ["Runbook library", "Incident tracker", "SLA dashboard", "Shift handoff notes"],
};

function getDomain(requirements: Record<string, unknown>): string | null {
  const text = JSON.stringify(requirements).toLowerCase();
  for (const domain of Object.keys(DOMAIN_CHIPS)) {
    if (text.includes(domain)) return domain;
  }
  return null;
}

export function IntakeChips({ projectId, onChipSelect }: IntakeChipsProps) {
  const consultantState = useStore((s) => s.consultantState);

  let chips: Array<{ label: string; autoSend: boolean }> = [];

  if (!consultantState || consultantState.turnCount === 0) {
    chips = HIGH_DEMAND_VERTICALS.map((label) => ({ label, autoSend: false }));
  } else if (consultantState.phase === 'CONVERGE' || (consultantState.phase === 'DISCOVER' && consultantState.turnCount >= 3)) {
    chips = [
      { label: "Generate Plan ->", autoSend: true },
      { label: "Add a constraint", autoSend: false },
      { label: "What's excluded?", autoSend: false },
    ];
    const domain = getDomain(consultantState.requirements);
    if (domain && DOMAIN_CHIPS[domain]) {
      chips = [...chips, ...DOMAIN_CHIPS[domain].slice(0, 3).map((l) => ({ label: l, autoSend: false }))];
    }
  } else if (consultantState.phase === 'PRD_REVIEW') {
    chips = [
      { label: "Looks accurate -- approve", autoSend: true },
      { label: "Change the scope", autoSend: false },
      { label: "Adjust the pricing", autoSend: false },
    ];
  } else {
    const domain = getDomain(consultantState.requirements);
    if (domain && DOMAIN_CHIPS[domain]) {
      chips = DOMAIN_CHIPS[domain].map((l) => ({ label: l, autoSend: false }));
    } else {
      chips = HIGH_DEMAND_VERTICALS.map((label) => ({ label, autoSend: false }));
    }
  }

  if (!chips.length) return null;

  const handleChip = async (chip: { label: string; autoSend: boolean }) => {
    if (chip.autoSend) {
      try {
        await sendIntakeAction(projectId, { type: 'message', text: chip.label });
      } catch {
        onChipSelect(chip.label, true);
      }
    } else {
      onChipSelect(chip.label, false);
    }
  };

  return (
    <div className="px-3 py-2 flex flex-wrap gap-2 border-t border-[var(--border)]">
      {chips.map((chip) => (
        <button
          key={chip.label}
          onClick={() => handleChip(chip)}
          className={`px-3 py-1.5 text-xs font-mono border transition-colors ${
            chip.autoSend
              ? 'border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-black'
              : 'border-[var(--border-strong)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]'
          }`}
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}
