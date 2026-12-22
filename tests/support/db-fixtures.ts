import { randomBytes } from "node:crypto";
import { inArray, or, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { appUsers, auditLogs, userBranchScopes } from "@/src/shared/db/schema";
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

  return { createUser, testIp, cleanup, ids };
}
