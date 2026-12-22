import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, validateSessionToken, type ValidatedSession } from "./session";

/**
 * Data Access Layer entry point for authentication.
 * Every protected page, Server Action and Route Handler must call one of these;
 * proxy.ts redirects are only a convenience, not the security boundary.
 */

/** Returns the current session or null. Memoized per render pass. */
export const getCurrentSession = cache(async (): Promise<ValidatedSession | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return validateSessionToken(token);
});

/** Returns the current session, or redirects to /login. */
export async function requireSession(): Promise<ValidatedSession> {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  return session;
}
