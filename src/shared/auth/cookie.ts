/**
 * Session cookie name. Kept free of server-only imports so proxy.ts can use it.
 * "__Host-" prefix (production, HTTPS) forces Secure, Path=/ and no Domain.
 */
export const SESSION_COOKIE =
  process.env.NODE_ENV === "production" ? "__Host-hams_session" : "hams_session";
