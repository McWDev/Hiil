import "server-only";
import { headers } from "next/headers";

export type ClientInfo = { ipAddress: string | null; userAgent: string | null };

/**
 * Client IP and user agent for audit logs and rate limits.
 * x-forwarded-for is only trustworthy behind a proxy that overwrites it
 * (e.g. Vercel); configure the deployment accordingly.
 */
export async function getClientInfo(): Promise<ClientInfo> {
  const h = await headers();
  const ipAddress = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
  return { ipAddress: ipAddress?.slice(0, 64) ?? null, userAgent: h.get("user-agent") };
}
