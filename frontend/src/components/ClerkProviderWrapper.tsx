'use client';

import { ClerkProvider } from '@clerk/clerk-react';
import { ClerkTokenBridge } from './ClerkTokenBridge';

const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || '';
const clerkEnabled = process.env.NEXT_PUBLIC_ENABLE_CLERK_AUTH === 'true';

export default function ClerkProviderWrapper({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!clerkEnabled || !PUBLISHABLE_KEY) {
    return <>{children}</>;
  }

  return (
    <ClerkProvider
      publishableKey={PUBLISHABLE_KEY}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/"
      signUpFallbackRedirectUrl="/"
    >
      <ClerkTokenBridge />
      {children}
    </ClerkProvider>
  );
}
