'use client';
import { BillingPanel } from '@features/payments/frontend';

export default function BillingPage() {
  return (
    <main className="min-h-screen bg-[#0a0a0a] flex items-start justify-center pt-16 px-4">
      <div className="w-full max-w-3xl">
        <h1 className="text-white font-mono text-lg mb-6">Billing</h1>
        <BillingPanel />
      </div>
    </main>
  );
}
