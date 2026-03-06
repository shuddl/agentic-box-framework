'use client';

import { useEffect, useState } from 'react';

const ACTIVITIES = [
  'Jennifer built a maintenance portal — 4 min ago',
  'Marcus deployed a client CRM — 12 min ago',
  'Priya launched a booking system — 23 min ago',
  'Tom shipped an invoice tracker — 31 min ago',
  'Sara built a team dashboard — 47 min ago',
  'Alex deployed a lead tracker — 1 hr ago',
];

export default function ActivityTicker() {
  const [idx, setIdx] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const t = setInterval(() => {
      setVisible(false);
      setTimeout(() => {
        setIdx((i) => (i + 1) % ACTIVITIES.length);
        setVisible(true);
      }, 300);
    }, 5000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="w-full border-b-2 border-[var(--border)] bg-[var(--bg-secondary)] px-4 py-1.5 flex items-center gap-3 overflow-hidden">
      <div className="h-1.5 w-1.5 shrink-0 bg-[var(--success)] animate-pulse" />
      <span
        className={`font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-opacity duration-300 ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {ACTIVITIES[idx]}
      </span>
    </div>
  );
}
