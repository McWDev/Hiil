import { randomBytes } from "node:crypto";
import { eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { appUsers, auditLogs, roles, userBranchScopes, userRoles } from "@/src/shared/db/schema";
import { hashPassword } from "@/src/shared/auth/password";

/** Unique, recognisable suffix for test rows ("zz_t_…"). */
export const uid = () => randomBytes(4).toString("hex");

/** Creates test users and removes them (with their sessions, scopes and audit rows) on cleanup. */
export function userFixtures() {
  const ids: string[] = [];
  const ips: string[] = [];

  async function createUser(opts: { password?: string; isMainCenter?: boolean; status?: "ACTIVE" | "SUSPENDED" } = {}) {
    const username = `zz_t_${uid()}`;
    const password = opts.password ?? "Test-Pass-12345";
    const [user] = await db
      .insert(appUsers)
      .values({
        username,
        email: `${username}@example.test`,
        fullName: "Test User",
        passwordHash: await hashPassword(password),
        status: opts.status ?? "ACTIVE",
        isMainCenter: opts.isMainCenter ?? false,
      })
      .returning();
    ids.push(user!.id);
    return { ...user!, password };
  }

  /** A fake client IP whose audit rows are deleted on cleanup. */
  function testIp() {
    const ip = `test-${uid()}`;
    ips.push(ip);
    return ip;
  }

  /** Gives a test user a role by code (catalogue must be synced: see db-setup). */
  async function grantRole(userId: string, roleCode: string) {
    const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.code, roleCode));
    if (!role) throw new Error(`Unknown role ${roleCode}`);
    await db.insert(userRoles).values({ userId, roleId: role.id });
  }

  async function assignBranch(userId: string, branchId: string) {
    await db.insert(userBranchScopes).values({ userId, branchId });
  }

  async function cleanup() {
    const conds = [];
    if (ids.length) {
      conds.push(inArray(auditLogs.entityId, ids), inArray(auditLogs.actorUserId, ids));
    }
    if (ips.length) conds.push(sql`${auditLogs.metadata}->>'ip' in ${ips}`);
    if (conds.length) await db.delete(auditLogs).where(or(...conds));
    if (ids.length) {
      await db.delete(userBranchScopes).where(inArray(userBranchScopes.userId, ids));
      await db.delete(appUsers).where(inArray(appUsers.id, ids)); // cascades sessions
    }
  }

  return { createUser, grantRole, assignBranch, testIp, cleanup, ids };
}
