'use client';

import { loadStripe } from '@stripe/stripe-js';
import { Elements } from '@stripe/react-stripe-js';
import { useMemo } from 'react';

const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '';

interface StripeWrapperProps {
  clientSecret: string;
  children: React.ReactNode;
}

export default function StripeWrapper({ clientSecret, children }: StripeWrapperProps) {
  const stripePromise = useMemo(() => loadStripe(PUBLISHABLE_KEY), []);

  if (!clientSecret) return <>{children}</>;

  return (
    <Elements stripe={stripePromise} options={{ clientSecret, appearance: { theme: 'night' } }}>
      {children}
    </Elements>
  );
}
