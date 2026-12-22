"use server";

import { redirect } from "next/navigation";
import { getCurrentSession } from "@/src/shared/auth/dal";
import { clearSessionCookie, revokeSession } from "@/src/shared/auth/session";
import { recordAudit } from "@/src/shared/audit/audit";

/** Sign out: revoke the session server-side (not just the cookie), audit, clear cookie. */
export async function logout(): Promise<void> {
  const session = await getCurrentSession();
  if (session) {
    await revokeSession(session.sessionId);
    await recordAudit({
      action: "auth.logout",
      entityType: "app_user",
      entityId: session.user.id,
      actorUserId: session.user.id,
    });
  }
  await clearSessionCookie();
  redirect("/login");
}
