'use client';

import { useEffect } from 'react';
import { useAuth } from '@clerk/nextjs';
import { setAuthTokenProvider } from '@/lib/api';

const CLERK_TOKEN_TEMPLATE = process.env.NEXT_PUBLIC_CLERK_TOKEN_TEMPLATE || 'agentbox_api';

export function ClerkTokenBridge() {
  const { getToken } = useAuth();

  useEffect(() => {
    setAuthTokenProvider(() => getToken({ template: CLERK_TOKEN_TEMPLATE }));
    return () => setAuthTokenProvider(null);
  }, [getToken]);

  return null;
}
