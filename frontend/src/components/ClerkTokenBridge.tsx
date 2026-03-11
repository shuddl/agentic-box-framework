'use client';

import { useEffect } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { setAuthTokenProvider } from '@/lib/api';

const CLERK_TOKEN_TEMPLATE = process.env.NEXT_PUBLIC_CLERK_TOKEN_TEMPLATE?.trim() || '';
const CLERK_USE_TOKEN_TEMPLATE = process.env.NEXT_PUBLIC_CLERK_USE_TOKEN_TEMPLATE === 'true';

let tokenTemplateDisabled = false;
let tokenTemplateWarningLogged = false;
let inflightTokenRequest: Promise<string | null> | null = null;

export function ClerkTokenBridge() {
  const { getToken, isLoaded, isSignedIn } = useAuth();

  useEffect(() => {
    const templateName = CLERK_USE_TOKEN_TEMPLATE ? CLERK_TOKEN_TEMPLATE : '';

    setAuthTokenProvider(async () => {
      if (inflightTokenRequest) return inflightTokenRequest;

      inflightTokenRequest = (async () => {
        if (!isLoaded || !isSignedIn) return null;

        // Optional template token path. Disable globally after first failure to avoid repeated 404s.
        if (!tokenTemplateDisabled && templateName) {
          try {
            const templated = await getToken({ template: templateName });
            if (templated) return templated;
            tokenTemplateDisabled = true;
          } catch (error) {
            tokenTemplateDisabled = true;
            if (!tokenTemplateWarningLogged) {
              tokenTemplateWarningLogged = true;
              console.debug('clerk_template_token_unavailable_falling_back_to_session', {
                template: templateName,
                message: error instanceof Error ? error.message : String(error),
              });
            }
          }
        }

        try {
          return await getToken();
        } catch {
          return null;
        }
      })();

      try {
        return await inflightTokenRequest;
      } finally {
        inflightTokenRequest = null;
      }
    });
    return () => setAuthTokenProvider(null);
  }, [getToken, isLoaded, isSignedIn]);

  return null;
}
