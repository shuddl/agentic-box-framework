'use client';

import { SignUp } from '@clerk/clerk-react';

export const runtime = 'edge';

export default function SignUpPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a]">
      <SignUp
        appearance={{
          elements: {
            rootBox: 'font-mono',
            card: 'bg-[#111] border-2 border-[#2a2a2a] shadow-none rounded-none',
            headerTitle: 'text-white font-mono text-sm uppercase tracking-[0.2em]',
            headerSubtitle: 'text-[#888] font-mono text-xs',
            formButtonPrimary:
              'bg-[#3b82f6] hover:bg-[#60a5fa] rounded-none font-mono text-xs uppercase tracking-[0.15em]',
            footerActionLink: 'text-[#3b82f6] font-mono text-xs',
            formFieldInput:
              'bg-[#1a1a1a] border-2 border-[#2a2a2a] text-white font-mono text-sm rounded-none focus:border-[#3b82f6]',
            formFieldLabel: 'text-[#888] font-mono text-xs uppercase tracking-[0.15em]',
          },
        }}
      />
    </div>
  );
}
