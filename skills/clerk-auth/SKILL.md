---
name: clerk-auth
description: Stop auth regressions by making Clerk wiring deterministic across frontend, middleware, and server handlers. Auto-activates when auth is intermittently failing, wiring protected routes, debugging session mismatch, or adding new API endpoints that need auth.
---

# SKILL: Clerk Authentication

## Purpose
Make "who is this user?" a hard invariant everywhere (UI + API + worker edge), with fast failure when env/config is wrong.

## When to Load
- Authentication is intermittently failing between environments
- You see "dev key" warnings, invalid secret errors, or session mismatch across redirects
- You're wiring protected routes, middleware, and API handlers and want one path, no improvisation
- Adding a new API endpoint that should be authenticated

## Prerequisites
- Clerk app created and configured with the correct domain(s)
- `@clerk/nextjs` installed
- Environment variables present at runtime:
  - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
  - `CLERK_SECRET_KEY`
  - `NEXT_PUBLIC_ENABLE_CLERK_AUTH=true` (feature flag)
  - `NEXT_PUBLIC_CLERK_TOKEN_TEMPLATE` (optional — for JWT template)
  - `NEXT_PUBLIC_CLERK_USE_TOKEN_TEMPLATE=true` (optional — enables template path)

## Architecture Pattern (AgentBox-specific)

```
ClerkProvider (layout.tsx)
  └── ClerkTokenBridge (injects token into api.ts setAuthTokenProvider)
        └── api.ts (adds Bearer token to every backend fetch)
              └── backend/src/index.ts (verifies token via Clerk JWT)

Middleware (middleware.ts)
  └── clerkMiddleware → protects non-public routes
        └── Public routes: /sign-in, /sign-up, /api/proxy
```

1. Frontend renders via `<ClerkProvider>` — UI session state
2. `ClerkTokenBridge` injects a live token provider into `api.ts`
3. Middleware enforces auth at the edge (deterministic redirect/deny)
4. Backend verifies Clerk JWT on every authenticated request
5. "User identity" is referenced by stable `userId` only (no email as ID)

## Invariants (Non-Negotiable)
- Server code never uses `NEXT_PUBLIC_*` env vars
- Client code never accesses `CLERK_SECRET_KEY`
- Middleware protection rules are explicit and minimal — no catch-all public routes
- One authoritative redirect origin (avoid redirect loops)
- `ClerkTokenBridge` is the only place tokens are fetched — not components directly

## Setup Steps

### 1) Provider wiring (layout.tsx)
```tsx
import { ClerkProvider } from "@clerk/nextjs";

export default function RootLayout({ children }) {
  return <ClerkProvider>{children}</ClerkProvider>;
}
```

### 2) Middleware (src/middleware.ts)
```ts
import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';

const clerkEnabled = process.env.NEXT_PUBLIC_ENABLE_CLERK_AUTH === 'true';

const isPublicRoute = createRouteMatcher([
  '/sign-in(.*)',
  '/sign-up(.*)',
  '/api/proxy(.*)',   // Add other public routes here — keep list short
]);

export default function middleware(req: NextRequest, event: NextFetchEvent) {
  if (!clerkEnabled) return NextResponse.next();  // Feature flag guard

  return clerkMiddleware((auth, request) => {
    if (!isPublicRoute(request)) {
      auth.protect();  // Redirects to /sign-in if unauthenticated
    }
  })(req, event);
}

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
};
```

### 3) Token bridge (ClerkTokenBridge.tsx)
```tsx
'use client';
import { useEffect } from 'react';
import { useAuth } from '@clerk/nextjs';
import { setAuthTokenProvider } from '@/lib/api';

const CLERK_TOKEN_TEMPLATE = process.env.NEXT_PUBLIC_CLERK_TOKEN_TEMPLATE?.trim() || '';
const CLERK_USE_TOKEN_TEMPLATE = process.env.NEXT_PUBLIC_CLERK_USE_TOKEN_TEMPLATE === 'true';

let tokenTemplateDisabled = false;
let inflightTokenRequest: Promise<string | null> | null = null;

export function ClerkTokenBridge() {
  const { getToken, isLoaded, isSignedIn } = useAuth();

  useEffect(() => {
    const templateName = CLERK_USE_TOKEN_TEMPLATE ? CLERK_TOKEN_TEMPLATE : '';

    setAuthTokenProvider(async () => {
      if (inflightTokenRequest) return inflightTokenRequest;

      inflightTokenRequest = (async () => {
        if (!isLoaded || !isSignedIn) return null;

        // Try template token first; fall back to session token on any failure
        if (!tokenTemplateDisabled && templateName) {
          try {
            const templated = await getToken({ template: templateName });
            if (templated) return templated;
            tokenTemplateDisabled = true;
          } catch (error) {
            tokenTemplateDisabled = true;
            console.debug('clerk_template_token_unavailable_falling_back_to_session', { template: templateName });
          }
        }

        try { return await getToken(); } catch { return null; }
      })();

      try { return await inflightTokenRequest; } finally { inflightTokenRequest = null; }
    });
    return () => setAuthTokenProvider(null);
  }, [getToken, isLoaded, isSignedIn]);

  return null;
}
```

### 4) Backend JWT verification (src/index.ts)
```ts
import { verifyToken } from '@clerk/backend';

async function getAuthenticatedUserId(request: Request, env: Env): Promise<string | null> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7);
  try {
    const payload = await verifyToken(token, { secretKey: env.CLERK_SECRET_KEY });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

// In each handler:
const userId = await getAuthenticatedUserId(request, env);
if (!userId) return new Response('Unauthorized', { status: 401 });
```

## Common Failure Patterns

### "dev key" warning in logs
- **Cause**: `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` starts with `pk_test_` in a production environment
- **Fix**: Switch to `pk_live_` key, or confirm you intended dev mode

### Session mismatch after redirect
- **Cause**: Middleware matcher is too broad, or `ClerkProvider` is missing on a page
- **Fix**: Verify `ClerkProvider` is in root layout, not a sub-layout. Check `isPublicRoute` patterns don't accidentally bypass auth.

### 401 from backend when frontend is authenticated
- **Cause**: `ClerkTokenBridge` not mounted, or `api.ts` not calling `getAuthToken()`
- **Fix**: Ensure `<ClerkTokenBridge />` is rendered inside `<ClerkProvider>` on every protected page. Check that `api.ts` attaches `Authorization: Bearer <token>` header.

### Token template 404 (harmless but noisy)
- **Cause**: Template name doesn't exist in Clerk dashboard
- **Fix**: Create the template in Clerk dashboard at clerk.box.j--a.net, or set `NEXT_PUBLIC_CLERK_USE_TOKEN_TEMPLATE=false`
- **Note**: Already downgraded to `console.debug` — no user impact

### "Invalid secret key" in backend
- **Cause**: `CLERK_SECRET_KEY` env var missing or wrong in backend worker
- **Fix**: Check `wrangler.toml` or Cloudflare worker secrets. Secret must match the Clerk app used by the frontend.

## Debugging Checklist

```
[ ] NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY set and starts with pk_live_ (prod) or pk_test_ (dev)
[ ] CLERK_SECRET_KEY set in backend worker secrets (wrangler secret put CLERK_SECRET_KEY)
[ ] NEXT_PUBLIC_ENABLE_CLERK_AUTH=true in frontend .env
[ ] <ClerkProvider> wraps root layout (not just some pages)
[ ] <ClerkTokenBridge /> rendered inside <ClerkProvider> on every authenticated page
[ ] Middleware matcher covers all routes (check config.matcher)
[ ] isPublicRoute list is minimal and explicit — no catch-alls
[ ] Backend verifyToken uses same Clerk app as frontend (same publishable key prefix)
[ ] Clerk custom domain configured: clerk.box.j--a.net
```

## AgentBox-Specific Notes

- **Custom domain**: `clerk.box.j--a.net` — all Clerk API calls route here
- **Token bridge location**: `frontend/src/components/ClerkTokenBridge.tsx`
- **API token injection**: `frontend/src/lib/api.ts` → `setAuthTokenProvider()`
- **Middleware**: `frontend/src/middleware.ts` — feature-flagged via `NEXT_PUBLIC_ENABLE_CLERK_AUTH`
- **Backend verification**: `backend/src/index.ts` → `getAuthenticatedUserId()`
- The token template path is optional — session tokens work fine as fallback
