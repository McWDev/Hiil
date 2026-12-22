import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { appUsers, auditLogs, branches, sessions, userInvitations } from "@/src/shared/db/schema";
import { loadAccess } from "@/src/modules/identity/rbac/access";
import type { Access } from "@/src/modules/identity/rbac/policy";
import {
  changeUserStatus,
  createUser,
  issueSignInLink,
  updateUserAccess,
  type CreateUserInput,
} from "@/src/modules/identity/users/commands";
import { acceptInvitation, inspectInvitation } from "@/src/modules/identity/users/invitations";
import { getUserDetail, listUsers } from "@/src/modules/identity/users/queries";
import { authenticate } from "@/src/modules/identity/authenticate";
import { createSession, validateSessionToken } from "@/src/shared/auth/session";
import { uid, userFixtures } from "../support/db-fixtures";

const fx = userFixtures();
const tag = `zz_t_${uid()}`;
const branchIds: string[] = [];
let A = "";
let B = "";
const as: Record<"sa" | "mca" | "ba" | "teacher", Access> = {} as never;
const ids: Record<string, string> = {};

const accessOf = async (u: { id: string; username: string; fullName: string; isMainCenter: boolean }) =>
  loadAccess({ id: u.id, username: u.username, fullName: u.fullName, isMainCenter: u.isMainCenter });

const input = (over: Partial<CreateUserInput>): CreateUserInput => ({
  username: `${tag}_${uid()}`,
  fullName: "New Person",
  email: "",
  isMainCenter: false,
  roleCodes: [],
  branchIds: [],
  ...over,
});

/** Creates through the use case and tracks the account for cleanup. */
async function create(actor: Access, over: Partial<CreateUserInput>) {
  const r = await createUser(actor, input(over));
  if (r.ok) fx.ids.push(r.userId);
  return r;
}

const accept = (token: string, password: string) =>
  acceptInvitation({ token, password, ipAddress: null, userAgent: "vitest" });

beforeAll(async () => {
  const [a, b] = await db
    .insert(branches)
    .values([
      { code: `ZZT${uid()}`, name: "Users test A", status: "ACTIVE" },
      { code: `ZZT${uid()}`, name: "Users test B", status: "ACTIVE" },
    ])
    .returning();
  A = a!.id;
  B = b!.id;
  branchIds.push(A, B);

  const sa = await fx.createUser({ isMainCenter: true });
  await fx.grantRole(sa.id, "SUPER_ADMIN");
  const mca = await fx.createUser({ isMainCenter: true });
  await fx.grantRole(mca.id, "MAIN_CENTER_ADMIN");
  const ba = await fx.createUser();
  await fx.grantRole(ba.id, "BRANCH_ADMIN");
  await fx.assignBranch(ba.id, A);
  const teacher = await fx.createUser();
  await fx.grantRole(teacher.id, "TEACHER");
  await fx.assignBranch(teacher.id, A);
  Object.assign(ids, { sa: sa.id, mca: mca.id, ba: ba.id });
  as.sa = await accessOf(sa);
  as.mca = await accessOf(mca);
  as.ba = await accessOf(ba);
  as.teacher = await accessOf(teacher);
});

afterAll(async () => {
  await fx.cleanup();
  await db.delete(branches).where(inArray(branches.id, branchIds));
});

describe("invite → accept", () => {
  it("creates an INVITED account with roles and a one-time link that activates it", async () => {
    const r = await create(as.sa, { isMainCenter: true, roleCodes: ["AUDITOR"], email: `${tag}@Example.test` });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [u] = await db.select().from(appUsers).where(eq(appUsers.id, r.userId));
    expect(u).toMatchObject({ status: "INVITED", passwordHash: null, email: `${tag}@example.test` });

    expect(await inspectInvitation(r.token)).toMatchObject({ purpose: "INVITE", username: u!.username });
    expect(await accept(r.token, "short")).toMatchObject({ ok: false, reason: "weak" });
    expect(await accept(r.token, "calm-harbor-lights-8")).toEqual({ ok: true, username: u!.username });

    const [after] = await db.select().from(appUsers).where(eq(appUsers.id, r.userId));
    expect(after!.status).toBe("ACTIVE");
    expect((await authenticate({ identifier: u!.username, password: "calm-harbor-lights-8", ipAddress: null, userAgent: "t" })).ok).toBe(true);
    expect(await accept(r.token, "calm-harbor-lights-9")).toEqual({ ok: false, reason: "invalid" }); // single use
    expect(await inspectInvitation(r.token)).toBeNull();

    const events = await db.select({ action: auditLogs.action }).from(auditLogs).where(eq(auditLogs.entityId, r.userId));
    expect(events.map((e) => e.action)).toEqual(expect.arrayContaining(["user.invited", "user.invitation.accepted"]));
  });

  it("stores only a hash of the link token", async () => {
    const r = await create(as.sa, { isMainCenter: true });
    if (!r.ok) throw new Error("create failed");
    const rows = await db.select().from(userInvitations).where(eq(userInvitations.userId, r.userId));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).toHaveLength(64);
    expect(rows[0]!.tokenHash).not.toContain(r.token);
  });

  it("rejects duplicate usernames", async () => {
    const username = `${tag}_dup`;
    expect((await create(as.sa, { username, isMainCenter: true })).ok).toBe(true);
    expect(await create(as.sa, { username, isMainCenter: true })).toMatchObject({
      ok: false,
      fieldErrors: { username: ["This username is already taken."] },
    });
  });
});

describe("delegation limits on create", () => {
  it("Branch Admin adds a Cashier to their own branch", async () => {
    expect((await create(as.ba, { roleCodes: ["CASHIER"], branchIds: [A] })).ok).toBe(true);
  });

  it("Branch Admin cannot add people to another branch", async () => {
    expect(await create(as.ba, { roleCodes: ["CASHIER"], branchIds: [B] })).toMatchObject({ ok: false });
  });

  it("Branch Admin cannot appoint another Branch Admin", async () => {
    const r = await create(as.ba, { roleCodes: ["BRANCH_ADMIN"], branchIds: [A] });
    expect(r).toMatchObject({ ok: false, fieldErrors: { roleCodes: [expect.stringContaining("not allowed")] } });
  });

  it("Branch Admin cannot create Main Center accounts or accounts without a branch", async () => {
    expect(await create(as.ba, { isMainCenter: true })).toMatchObject({ ok: false });
    expect(await create(as.ba, { roleCodes: ["TEACHER"] })).toMatchObject({ ok: false, fieldErrors: { branchIds: expect.any(Array) } });
  });

  it("Main Center Admin cannot create Super Admins", async () => {
    expect(await create(as.mca, { isMainCenter: true, roleCodes: ["SUPER_ADMIN"] })).toMatchObject({ ok: false });
  });

  it("roles without users.manage cannot create accounts", async () => {
    expect(await create(as.teacher, { roleCodes: ["TEACHER"], branchIds: [A] })).toEqual({
      ok: false,
      error: "You do not have permission to do this.",
    });
  });
});

describe("roles, branches and status", () => {
  it("Branch Admin changes a staff member's roles within their branch, audited with before/after", async () => {
    const r = await create(as.ba, { roleCodes: ["CASHIER"], branchIds: [A] });
    if (!r.ok) throw new Error("create failed");
    expect(await updateUserAccess(as.ba, r.userId, { roleCodes: ["CASHIER", "TEACHER"], branchIds: [A] })).toEqual({
      ok: true,
      changed: true,
    });
    expect(await updateUserAccess(as.ba, r.userId, { roleCodes: ["CASHIER", "TEACHER"], branchIds: [A] })).toEqual({
      ok: true,
      changed: false,
    });
    expect(await updateUserAccess(as.ba, r.userId, { roleCodes: ["CASHIER"], branchIds: [] })).toMatchObject({ ok: false });
    expect(await updateUserAccess(as.ba, r.userId, { roleCodes: ["CASHIER"], branchIds: [A, B] })).toMatchObject({ ok: false });
    const [audit] = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, r.userId), eq(auditLogs.action, "user.access.changed")));
    expect(audit!.metadata).toMatchObject({ before: { roles: ["CASHIER"] }, after: { roles: ["CASHIER", "TEACHER"] } });
  });

  it("accounts outside the actor's branches are invisible and untouchable", async () => {
    const r = await create(as.sa, { roleCodes: ["TEACHER"], branchIds: [B] });
    if (!r.ok) throw new Error("create failed");
    expect(await getUserDetail(as.ba, r.userId)).toBeNull();
    expect(await updateUserAccess(as.ba, r.userId, { roleCodes: [], branchIds: [A] })).toMatchObject({ ok: false });
    expect(await changeUserStatus(as.ba, r.userId, "suspend", null)).toMatchObject({ ok: false });
    const visible = (await listUsers(as.ba, { q: tag })).map((u) => u.id);
    expect(visible).not.toContain(r.userId);
    expect((await listUsers(as.sa, { q: tag })).map((u) => u.id)).toContain(r.userId);
  });

  it("protects senior accounts and the actor's own account", async () => {
    expect(await changeUserStatus(as.mca, ids.sa!, "suspend", null)).toMatchObject({ ok: false, error: expect.stringContaining("not allowed to assign") });
    expect(await changeUserStatus(as.sa, ids.sa!, "suspend", null)).toMatchObject({ ok: false, error: expect.stringContaining("your own") });
    expect(await updateUserAccess(as.ba, ids.ba!, { roleCodes: [], branchIds: [A] })).toMatchObject({ ok: false });
  });

  it("suspending signs the person out and cancels links; reactivating restores the right status", async () => {
    const r = await create(as.ba, { roleCodes: ["CASHIER"], branchIds: [A] });
    if (!r.ok) throw new Error("create failed");
    await accept(r.token, "steady-orange-path-4");
    const { token: session } = await createSession(r.userId);
    const link = await issueSignInLink(as.ba, r.userId);
    expect(link).toMatchObject({ ok: true, purpose: "RESET" });

    expect(await changeUserStatus(as.ba, r.userId, "suspend", "Left early")).toEqual({ ok: true, status: "SUSPENDED" });
    expect(await validateSessionToken(session)).toBeNull();
    if (link.ok) expect(await inspectInvitation(link.token)).toBeNull();
    expect(await changeUserStatus(as.ba, r.userId, "suspend", null)).toMatchObject({ ok: false });
    expect(await issueSignInLink(as.ba, r.userId)).toMatchObject({ ok: false });
    expect(await changeUserStatus(as.ba, r.userId, "reactivate", null)).toEqual({ ok: true, status: "ACTIVE" });

    const open = await db
      .select()
      .from(sessions)
      .where(and(eq(sessions.userId, r.userId), isNull(sessions.revokedAt)));
    expect(open).toHaveLength(0);
  });

  it("reactivating an account that never set a password returns it to INVITED", async () => {
    const r = await create(as.ba, { roleCodes: ["TEACHER"], branchIds: [A] });
    if (!r.ok) throw new Error("create failed");
    expect(await changeUserStatus(as.ba, r.userId, "deactivate", null)).toEqual({ ok: true, status: "DISABLED" });
    expect(await changeUserStatus(as.ba, r.userId, "reactivate", null)).toEqual({ ok: true, status: "INVITED" });
  });
});

describe("sign-in links", () => {
  it("a new link replaces the old one; a reset link sets a new password", async () => {
    const r = await create(as.sa, { isMainCenter: true, roleCodes: ["AUDITOR"] });
    if (!r.ok) throw new Error("create failed");
    const second = await issueSignInLink(as.sa, r.userId);
    if (!second.ok) throw new Error("issue failed");
    expect(second.purpose).toBe("INVITE");
    expect(await inspectInvitation(r.token)).toBeNull();
    expect((await accept(second.token, "quiet-forest-river-2")).ok).toBe(true);

    const reset = await issueSignInLink(as.sa, r.userId);
    if (!reset.ok) throw new Error("reset failed");
    expect(reset.purpose).toBe("RESET");
    expect((await accept(reset.token, "bright-meadow-stone-5")).ok).toBe(true);
    const [u] = await db.select().from(appUsers).where(eq(appUsers.id, r.userId));
    expect((await authenticate({ identifier: u!.username, password: "bright-meadow-stone-5", ipAddress: null, userAgent: "t" })).ok).toBe(true);
  });

  it("garbage and empty tokens are rejected", async () => {
    expect(await inspectInvitation("nope")).toBeNull();
    expect(await inspectInvitation("")).toBeNull();
    expect(await accept("x".repeat(200), "bright-meadow-stone-5")).toEqual({ ok: false, reason: "invalid" });
  });
});
