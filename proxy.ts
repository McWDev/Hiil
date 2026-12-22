import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/src/shared/auth/cookie";

/**
 * Optimistic route protection (no database access — runs on every request).
 * It only checks that a session cookie is present; the real check
 * (valid, unexpired, unrevoked, user ACTIVE) happens in the Data Access Layer
 * (requireSession) in every protected page and Server Action.
 */
const PUBLIC_PATHS = ["/login", "/invite"];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = request.cookies.has(SESSION_COOKIE);
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (pathname === "/") {
    return NextResponse.redirect(new URL(hasSession ? "/dashboard" : "/login", request.url));
  }

  if (!isPublic && !hasSession) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  // Skip Next.js internals, API routes and static files (anything with a file extension).
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.[\\w]+$).*)"],
};
