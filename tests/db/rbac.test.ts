import { afterAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { permissions, rolePermissions, roles } from "@/src/shared/db/schema";
import { ALL_PERMISSIONS, ROLES } from "@/src/modules/identity/rbac/catalog";
import { syncRbacCatalog } from "@/src/modules/identity/rbac/sync";
import { loadAccess } from "@/src/modules/identity/rbac/access";
import { can, scopeFor } from "@/src/modules/identity/rbac/policy";
import { uid, userFixtures } from "../support/db-fixtures";
import { branches } from "@/src/shared/db/schema";

const fx = userFixtures();
const branchIds: string[] = [];
afterAll(async () => {
  await fx.cleanup();
  for (const id of branchIds) await db.delete(branches).where(eq(branches.id, id));
});

const asAccessUser = (u: { id: string; username: string; fullName: string; isMainCenter: boolean }) => ({
  id: u.id,
  username: u.username,
  fullName: u.fullName,
  isMainCenter: u.isMainCenter,
});

describe("RBAC catalogue in the database", () => {
  it("sync is idempotent and matches the catalogue", async () => {
    const again = await syncRbacCatalog();
    expect(again).toMatchObject({ grantsAdded: 0, grantsRemoved: 0, removedPermissions: [] });
    const [p] = await db.select({ n: sql<number>`count(*)::int` }).from(permissions);
    expect(p!.n).toBe(ALL_PERMISSIONS.length);
    for (const role of ROLES) {
      const [r] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(rolePermissions)
        .innerJoin(roles, eq(roles.id, rolePermissions.roleId))
        .where(eq(roles.code, role.code));
      expect(r!.n, role.code).toBe(new Set(role.permissions).size);
    }
  });

  it("sync repairs a role whose permissions were tampered with", async () => {
    const [cashier] = await db.select().from(roles).where(eq(roles.code, "CASHIER"));
    const [reverse] = await db.select().from(permissions).where(eq(permissions.code, "finance.payments.reverse"));
    await db.insert(rolePermissions).values({ roleId: cashier!.id, permissionId: reverse!.id });
    const s = await syncRbacCatalog();
    expect(s.grantsRemoved).toBe(1);
  });
});

describe("loadAccess", () => {
  it("loads branch roles with the user's branches", async () => {
    const [b] = await db.insert(branches).values({ code: `ZZT${uid()}`, name: "RBAC test", status: "ACTIVE" }).returning();
    branchIds.push(b!.id);
    const u = await fx.createUser();
    await fx.grantRole(u.id, "TEACHER");
    await fx.assignBranch(u.id, b!.id);

    const access = await loadAccess(asAccessUser(u));
    expect(access.roles.map((r) => r.code)).toEqual(["TEACHER"]);
    expect(scopeFor(access, "attendance.record")).toEqual([b!.id]);
    expect(can(access, "exams.results.publish", b!.id)).toBe(false);
  });

  it("gives Main Center Super Admins every permission everywhere", async () => {
    const u = await fx.createUser({ isMainCenter: true });
    await fx.grantRole(u.id, "SUPER_ADMIN");
    const access = await loadAccess(asAccessUser(u));
    for (const p of ALL_PERMISSIONS) expect(scopeFor(access, p), p).toBe("all");
  });

  it("ignores an institution role held by a non-Main Center account", async () => {
    const u = await fx.createUser({ isMainCenter: false });
    await fx.grantRole(u.id, "SUPER_ADMIN");
    const access = await loadAccess(asAccessUser(u));
    expect(access.roles).toEqual([]);
    expect(can(access, "users.manage")).toBe(false);
  });

  it("an account with no role has no permissions", async () => {
    const u = await fx.createUser({ isMainCenter: true });
    const access = await loadAccess(asAccessUser(u));
    expect(access.institution.size + access.branch.size).toBe(0);
  });
});
