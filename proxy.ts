import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/cookie";

/**
 * First line of defence for signed-in areas (Next.js proxy, formerly "middleware"):
 *  - visitors without a session cookie are sent to /login before any page work happens;
 *  - private pages are marked no-store, so browsers and shared caches never keep a copy
 *    (no account data in the back/forward cache on a shared phone or computer).
 * It is an optimistic check only. Real authorization (session validity and timeouts, account
 * status, roles and privileges) happens in the server guards (lib/auth/guards.ts) on every
 * protected page, server action and route handler.
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.has(SESSION_COOKIE)) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  const response = NextResponse.next();
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/employer/:path*", "/admin/:path*", "/account-status", "/account/:path*", "/support/chat"],
};
