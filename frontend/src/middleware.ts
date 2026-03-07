import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';

const clerkEnabled = process.env.NEXT_PUBLIC_ENABLE_CLERK_AUTH === 'true';

const isPublicRoute = createRouteMatcher([
  '/',
  '/admin(.*)',
  '/sign-in(.*)',
  '/sign-up(.*)',
  '/api/proxy(.*)',
]);

export default function middleware(req: NextRequest, event: NextFetchEvent) {
  if (!clerkEnabled) {
    return NextResponse.next();
  }

  return clerkMiddleware((auth, request) => {
    if (!isPublicRoute(request)) {
      auth.protect();
    }
  })(req, event);
}

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
};
