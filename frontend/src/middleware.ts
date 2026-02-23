import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';
import { clerkMiddleware } from '@clerk/nextjs/server';

const clerkEnabled = process.env.NEXT_PUBLIC_ENABLE_CLERK_AUTH === 'true';
const handler = clerkMiddleware();
const PROXY_PATH_PREFIX = '/api/proxy';

export default function middleware(req: NextRequest, event: NextFetchEvent) {
  if (!clerkEnabled) {
    return NextResponse.next();
  }
  const pathname = req.nextUrl.pathname;
  if (pathname === PROXY_PATH_PREFIX || pathname.startsWith(`${PROXY_PATH_PREFIX}/`)) {
    return NextResponse.next();
  }
  return handler(req, event);
}

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
};
