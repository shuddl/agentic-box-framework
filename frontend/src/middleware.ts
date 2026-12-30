import { NextResponse, type NextRequest } from 'next/server';

// Request identity is enforced by the backend. Local development uses
// DEV_BYPASS_AUTH and the x-user-id header. Production uses Cloudflare Access
// when REQUIRE_CLOUDFLARE_ACCESS is enabled.
export default function middleware(_req: NextRequest) {
  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
};
