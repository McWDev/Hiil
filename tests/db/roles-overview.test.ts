import { afterAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { branches, permissions, rolePermissions, roles } from "@/src/shared/db/schema";
import { ALL_PERMISSIONS, ROLES } from "@/src/modules/identity/rbac/catalog";
import { loadAccess } from "@/src/modules/identity/rbac/access";
import { getRolesOverview } from "@/src/modules/identity/rbac/overview";
import { syncRbacCatalog } from "@/src/modules/identity/rbac/sync";
import { uid, userFixtures } from "../support/db-fixtures";

const fx = userFixtures();
const branchIds: string[] = [];
afterAll(async () => {
  await syncRbacCatalog(); // undo any tampering
  await fx.cleanup();
  if (branchIds.length) await db.delete(branches).where(inArray(branches.id, branchIds));
});

const accessOf = (u: { id: string; username: string; fullName: string; isMainCenter: boolean }) =>
  loadAccess({ id: u.id, username: u.username, fullName: u.fullName, isMainCenter: u.isMainCenter });

describe("roles overview", () => {
  it("lists the built-in roles in catalogue order with their permissions and no drift", async () => {
    const sa = await fx.createUser({ isMainCenter: true });
    await fx.grantRole(sa.id, "SUPER_ADMIN");
    const o = await getRolesOverview(await accessOf(sa));
    expect(o.roles.map((r) => r.code)).toEqual(ROLES.map((r) => r.code));
    expect(o.drift).toEqual([]);
    expect(o.roles.find((r) => r.code === "SUPER_ADMIN")!.permissions).toHaveLength(ALL_PERMISSIONS.length);
    expect(o.roles.find((r) => r.code === "BRANCH_ADMIN")!.delegates).toContain("Teacher");
    expect(o.roles.find((r) => r.code === "SUPER_ADMIN")!.memberCount).toBeGreaterThanOrEqual(1);
  });

  it("groups every permission exactly once", async () => {
    const sa = await fx.createUser({ isMainCenter: true });
    await fx.grantRole(sa.id, "SUPER_ADMIN");
    const { groups } = await getRolesOverview(await accessOf(sa));
    const codes = groups.flatMap((g) => g.permissions.map((p) => p.code));
    expect(codes.sort()).toEqual([...ALL_PERMISSIONS].sort());
    expect(groups.map((g) => g.label)).toContain("Users and roles");
  });

  it("counts only people the viewer may see", async () => {
    const [x, y] = await db
      .insert(branches)
      .values([
        { code: `ZZT${uid()}`, name: "Overview X", status: "ACTIVE" },
        { code: `ZZT${uid()}`, name: "Overview Y", status: "ACTIVE" },
      ])
      .returning();
    branchIds.push(x!.id, y!.id);
    const ba = await fx.createUser();
    await fx.grantRole(ba.id, "BRANCH_ADMIN");
    await fx.assignBranch(ba.id, x!.id);
    for (const branch of [x!, y!]) {
      const t = await fx.createUser();
      await fx.grantRole(t.id, "TEACHER");
      await fx.assignBranch(t.id, branch.id);
    }
    const sa = await fx.createUser({ isMainCenter: true });
    await fx.grantRole(sa.id, "SUPER_ADMIN");

    const teachersFor = async (u: typeof ba) =>
      (await getRolesOverview(await accessOf(u))).roles.find((r) => r.code === "TEACHER")!.memberCount;
    expect(await teachersFor(ba)).toBe(1);
    expect(await teachersFor(sa)).toBeGreaterThanOrEqual(2);
  });

  it("flags roles whose stored permissions drifted from the catalogue", async () => {
    const [cashier] = await db.select().from(roles).where(eq(roles.code, "CASHIER"));
    const [reverse] = await db.select().from(permissions).where(eq(permissions.code, "finance.payments.reverse"));
    await db.insert(rolePermissions).values({ roleId: cashier!.id, permissionId: reverse!.id });
    const sa = await fx.createUser({ isMainCenter: true });
    await fx.grantRole(sa.id, "SUPER_ADMIN");
    expect((await getRolesOverview(await accessOf(sa))).drift).toEqual(["Cashier"]);
    await syncRbacCatalog();
    expect((await getRolesOverview(await accessOf(sa))).drift).toEqual([]);
  });
});
