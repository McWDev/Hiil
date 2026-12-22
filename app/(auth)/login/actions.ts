"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import * as z from "zod";
import { authenticate, LOCKOUT_MINUTES, MAX_FAILED_ATTEMPTS } from "@/src/modules/identity/authenticate";
import { PASSWORD_MAX_LENGTH } from "@/src/shared/auth/password";
import {
  SESSION_COOKIE,
  createSession,
  setSessionCookie,
  validateSessionToken,
  revokeSession,
} from "@/src/shared/auth/session";

export type LoginState = {
  error?: string;
  fieldErrors?: { identifier?: string[]; password?: string[] };
  identifier?: string; // echoed back so the field is not cleared
};

const LoginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, { error: "Enter your username or email." })
    .max(255, { error: "Too long." }),
  password: z
    .string()
    .min(1, { error: "Enter your password." })
    .max(PASSWORD_MAX_LENGTH, { error: "Too long." }),
  next: z.string().optional(),
});

const GENERIC_ERROR = `Invalid username or password. After ${MAX_FAILED_ATTEMPTS} failed attempts an account is locked for ${LOCKOUT_MINUTES} minutes.`;

/** Only allow same-site relative paths, to prevent open redirects. */
function safeNextPath(next: string | undefined): string {
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")) {
    return next;
  }
  return "/dashboard";
}

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = LoginSchema.safeParse({
    identifier: formData.get("identifier"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });

  const identifier = String(formData.get("identifier") ?? "").slice(0, 255);
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, identifier };
  }

  const h = await headers();
  const ipAddress = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
  const userAgent = h.get("user-agent");

  const result = await authenticate({
    identifier: parsed.data.identifier,
    password: parsed.data.password,
    ipAddress,
    userAgent,
  });

  if (!result.ok) {
    return {
      error:
        result.reason === "rate_limited"
          ? "Too many failed sign-in attempts from this network. Please wait 15 minutes and try again."
          : GENERIC_ERROR,
      identifier,
    };
  }

  // Session rotation: drop any existing session before issuing a new one.
  const existing = (await cookies()).get(SESSION_COOKIE)?.value;
  if (existing) {
    const old = await validateSessionToken(existing);
    if (old) await revokeSession(old.sessionId);
  }

  const { token, expiresAt } = await createSession(result.userId, { ipAddress, userAgent });
  await setSessionCookie(token, expiresAt);

  redirect(safeNextPath(parsed.data.next)); // outside try/catch: redirect() throws by design
}
