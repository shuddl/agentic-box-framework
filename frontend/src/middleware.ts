import { NextResponse, type NextRequest } from 'next/server';

// Auth enforcement is handled by the backend (Clerk JWT verification via JWKS).
// The frontend uses client-side <SignedIn>/<SignedOut> for UI gating.
// No server-side Clerk middleware is needed on Cloudflare Pages (edge runtime).
export default function middleware(_req: NextRequest) {
  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
};
