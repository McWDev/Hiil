import "server-only";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { appUsers, sessions, userInvitations } from "@/src/shared/db/schema";
import { hashPassword } from "@/src/shared/auth/password";
import { passwordPolicyErrors } from "@/src/shared/auth/password-policy";
import { generateToken, hashToken } from "@/src/shared/auth/tokens";
import { recordAudit } from "@/src/shared/audit/audit";

/**
 * One-time sign-in links (docs/WORKFLOWS.md §8: "send secure expiring invitation").
 * There is no email service yet, so the administrator copies the link and sends it.
 * INVITE links activate a new account; RESET links let an administrator give an
 * existing user a way back in. Links are single-use and expire.
 */
export const INVITE_TTL_HOURS = 72;
export const RESET_TTL_HOURS = 24;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type InvitationPurpose = "INVITE" | "RESET";

/** Creates a link for the user and revokes any older open ones. Returns the raw token (show it once). */
export async function createInvitation(
  tx: Tx,
  userId: string,
  purpose: InvitationPurpose,
  createdBy: string | null,
): Promise<{ token: string; expiresAt: Date }> {
  await revokeOpenInvitations(tx, userId);
  const token = generateToken();
  const hours = purpose === "INVITE" ? INVITE_TTL_HOURS : RESET_TTL_HOURS;
  const [row] = await tx
    .insert(userInvitations)
    .values({
      userId,
      tokenHash: hashToken(token),
      purpose,
      createdBy,
      expiresAt: sql`now() + make_interval(hours => ${hours})`,
    })
    .returning({ expiresAt: userInvitations.expiresAt });
  return { token, expiresAt: row!.expiresAt };
}

export async function revokeOpenInvitations(tx: Tx, userId: string): Promise<void> {
  await tx
    .update(userInvitations)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(userInvitations.userId, userId), isNull(userInvitations.usedAt), isNull(userInvitations.revokedAt)));
}

/** The status a user must have for each kind of link to work. */
const REQUIRED_STATUS = { INVITE: "INVITED", RESET: "ACTIVE" } as const;

function openInvitation(tokenHash: string) {
  return and(
    eq(userInvitations.tokenHash, tokenHash),
    isNull(userInvitations.usedAt),
    isNull(userInvitations.revokedAt),
    gt(userInvitations.expiresAt, sql`now()`),
  );
}

export type InvitationInfo = { purpose: InvitationPurpose; username: string; fullName: string };

/** Who a link is for, or null if it is unknown, used, revoked, expired or no longer applicable. */
export async function inspectInvitation(token: string): Promise<InvitationInfo | null> {
  if (!token || token.length > 100) return null;
  const [row] = await db
    .select({
      purpose: userInvitations.purpose,
      username: appUsers.username,
      fullName: appUsers.fullName,
      status: appUsers.status,
    })
    .from(userInvitations)
    .innerJoin(appUsers, eq(appUsers.id, userInvitations.userId))
    .where(openInvitation(hashToken(token)))
    .limit(1);
  if (!row || row.status !== REQUIRED_STATUS[row.purpose]) return null;
  return { purpose: row.purpose, username: row.username, fullName: row.fullName };
}

export type AcceptResult =
  | { ok: true; username: string }
  | { ok: false; reason: "invalid" }
  | { ok: false; reason: "weak"; problems: string[] };

/** Sets the password from a valid link, activates the account and consumes the link. */
export async function acceptInvitation(input: {
  token: string;
  password: string;
  ipAddress: string | null;
  userAgent: string | null;
}): Promise<AcceptResult> {
  if (!input.token || input.token.length > 100) return { ok: false, reason: "invalid" };
  const tokenHash = hashToken(input.token);

  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: userInvitations.id,
        purpose: userInvitations.purpose,
        userId: appUsers.id,
        username: appUsers.username,
        status: appUsers.status,
      })
      .from(userInvitations)
      .innerJoin(appUsers, eq(appUsers.id, userInvitations.userId))
      .where(openInvitation(tokenHash))
      .for("update")
      .limit(1);
    if (!row || row.status !== REQUIRED_STATUS[row.purpose]) return { ok: false, reason: "invalid" } as const;

    const problems = passwordPolicyErrors(input.password, { username: row.username });
    if (problems.length) return { ok: false, reason: "weak", problems } as const;

    const passwordHash = await hashPassword(input.password);
    await tx
      .update(appUsers)
      .set({ passwordHash, status: "ACTIVE", failedLoginCount: 0, lockedUntil: null, updatedAt: sql`now()` })
      .where(eq(appUsers.id, row.userId));
    await tx.update(userInvitations).set({ usedAt: sql`now()` }).where(eq(userInvitations.id, row.id));
    await revokeOpenInvitations(tx, row.userId);
    await tx
      .update(sessions)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(sessions.userId, row.userId), isNull(sessions.revokedAt)));

    await recordAudit({
      action: row.purpose === "INVITE" ? "user.invitation.accepted" : "user.password.reset",
      entityType: "app_user",
      entityId: row.userId,
      actorUserId: row.userId,
      metadata: { ip: input.ipAddress, userAgent: input.userAgent?.slice(0, 200) ?? null },
    }, tx);
    return { ok: true, username: row.username } as const;
  });
}
