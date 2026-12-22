import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { auditLogs, branches, userBranchScopes } from "@/src/shared/db/schema";
import { loadAccess } from "@/src/modules/identity/rbac/access";
import { can, type Access } from "@/src/modules/identity/rbac/policy";
import { createBranch, transitionBranch, updateBranchDetails } from "@/src/modules/branches/commands";
import { getBranchDetail, listBranches } from "@/src/modules/branches/queries";
import { uid, userFixtures } from "../support/db-fixtures";

const fx = userFixtures();
const branchIds: string[] = [];
const as: Record<"mca" | "ba" | "requester" | "teacher", Access> = {} as never;
const ids: Record<string, string> = {};
let HOME = "";

type U = { id: string; username: string; fullName: string; isMainCenter: boolean };
const accessOf = (u: U) => loadAccess({ id: u.id, username: u.username, fullName: u.fullName, isMainCenter: u.isMainCenter });

const code = () => `ZZT-${uid().toUpperCase()}`;
const details = { name: "Test branch", address: "1 Test Road", phone: "+252 61 000", email: "", requestedStartDate: "" };

async function submit(actor: Access, over: Partial<typeof details & { code: string }> = {}) {
  const r = await createBranch(actor, { ...details, code: code(), ...over });
  if (r.ok) branchIds.push(r.branchId);
  return r;
}

async function newBranch(actor: Access = as.requester) {
  const r = await submit(actor);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.branchId;
}

const status = async (id: string) => (await db.select({ s: branches.status }).from(branches).where(eq(branches.id, id)))[0]!.s;

beforeAll(async () => {
  const [home] = await db.insert(branches).values({ code: `ZZT${uid()}`, name: "Home", status: "ACTIVE" }).returning();
  HOME = home!.id;
  branchIds.push(HOME);

  const mca = await fx.createUser({ isMainCenter: true });
  await fx.grantRole(mca.id, "MAIN_CENTER_ADMIN");
  const ba = await fx.createUser();
  await fx.grantRole(ba.id, "BRANCH_ADMIN");
  await fx.assignBranch(ba.id, HOME);
  const requester = await fx.createUser();
  await fx.grantRole(requester.id, "BRANCH_ADMIN");
  await fx.assignBranch(requester.id, HOME);
  const teacher = await fx.createUser();
  await fx.grantRole(teacher.id, "TEACHER");
  Object.assign(ids, { mca: mca.id, ba: ba.id, requester: requester.id, teacher: teacher.id });

  as.mca = await accessOf(mca);
  as.ba = await accessOf(ba);
  as.requester = await accessOf(requester);
  as.teacher = await accessOf(teacher); // no branch yet
});

afterAll(async () => {
  // Branches first: decided_by / submitted_by point at the test users.
  if (branchIds.length) {
    await db.delete(auditLogs).where(inArray(auditLogs.branchId, branchIds));
    await db.delete(userBranchScopes).where(inArray(userBranchScopes.branchId, branchIds));
    await db.delete(branches).where(inArray(branches.id, branchIds));
  }
  await fx.cleanup();
});

describe("creating a branch", () => {
  it("Main Center creates an active branch directly, with no approval step", async () => {
    const r = await submit(as.mca);
    expect(r).toMatchObject({ ok: true, status: "ACTIVE" });
    if (!r.ok) return;
    const [b] = await db.select().from(branches).where(eq(branches.id, r.branchId));
    expect(b!.status).toBe("ACTIVE");
    expect(b!.decidedBy).toBe(ids.mca);
    expect(b!.activatedAt).not.toBeNull();
    const d = await getBranchDetail(as.mca, r.branchId);
    expect(d!.history.map((h) => h.action)).toEqual(["branch.created"]);
  });

  it("a Branch Admin request starts pending and is audited", async () => {
    const r = await submit(as.requester, { code: code().toLowerCase() });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [b] = await db.select().from(branches).where(eq(branches.id, r.branchId));
    expect(b!.status).toBe("PENDING_APPROVAL");
    expect(b!.submittedBy).toBe(ids.requester);
    expect(b!.code).toBe(b!.code.toUpperCase());
    const audit = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, r.branchId), eq(auditLogs.action, "branch.submitted")));
    expect(audit).toHaveLength(1);
  });

  it("never reuses a code", async () => {
    const c = code();
    expect((await submit(as.requester, { code: c })).ok).toBe(true);
    const again = await submit(as.mca, { code: c });
    expect(again.ok).toBe(false);
    expect(!again.ok && "fieldErrors" in again && again.fieldErrors?.code).toBeTruthy();
  });

  it("validates the fields", async () => {
    const r = await submit(as.requester, { code: "a", name: "", email: "nope" });
    expect(r.ok).toBe(false);
    if (r.ok || !("fieldErrors" in r)) throw new Error("expected field errors");
    expect(Object.keys(r.fieldErrors ?? {}).sort()).toEqual(["code", "email", "name"]);
  });

  it("refuses people without branches.create", async () => {
    const r = await submit(as.teacher);
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("permission") });
  });
});

describe("decisions", () => {
  it("approve → activate → suspend → reactivate, with history", async () => {
    const id = await newBranch();
    expect(await transitionBranch(as.mca, id, "approve", null)).toMatchObject({ ok: true, status: "APPROVED" });
    expect(await transitionBranch(as.mca, id, "activate", null)).toMatchObject({ ok: true, status: "ACTIVE" });
    expect((await transitionBranch(as.mca, id, "suspend", "  ")).ok).toBe(false); // reason required
    expect(await transitionBranch(as.mca, id, "suspend", "Unpaid rent")).toMatchObject({ ok: true, status: "SUSPENDED" });
    expect(await transitionBranch(as.mca, id, "reactivate", null)).toMatchObject({ ok: true, status: "ACTIVE" });

    const [b] = await db.select().from(branches).where(eq(branches.id, id));
    expect(b!.decidedBy).toBe(ids.mca);
    expect(b!.activatedAt).not.toBeNull();

    const d = await getBranchDetail(as.mca, id);
    expect(d!.history.map((h) => h.action)).toEqual([
      "branch.reactivated",
      "branch.suspended",
      "branch.activated",
      "branch.approved",
      "branch.submitted",
    ]);
    expect((d!.history[1]!.metadata as { reason: string }).reason).toBe("Unpaid rent");
  });

  it("cannot skip activation or act from the wrong status", async () => {
    const id = await newBranch();
    const r = await transitionBranch(as.mca, id, "activate", null);
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("cannot be activated") });
    expect(await status(id)).toBe("PENDING_APPROVAL");
  });

  it("rejection needs a reason, which is stored for the requester", async () => {
    const id = await newBranch();
    expect((await transitionBranch(as.mca, id, "reject", "")).ok).toBe(false);
    expect((await transitionBranch(as.mca, id, "reject", "Too close to HOME")).ok).toBe(true);
    const d = await getBranchDetail(as.requester, id);
    expect(d!.branch.status).toBe("REJECTED");
    expect(d!.branch.decisionReason).toBe("Too close to HOME");
    expect(d!.actions).toEqual([]);
  });

  it("a Branch Admin cannot approve, even their own request", async () => {
    const id = await newBranch();
    const r = await transitionBranch(as.requester, id, "approve", null);
    expect(r).toMatchObject({ ok: false, error: "Only Main Center can make this decision." });
    expect(await status(id)).toBe("PENDING_APPROVAL");
  });

  it("archiving is blocked while people are assigned, then final", async () => {
    const id = await newBranch();
    await transitionBranch(as.mca, id, "approve", null);
    await fx.assignBranch(ids.teacher, id);
    const blocked = await transitionBranch(as.mca, id, "archive", "Closing");
    expect(blocked).toMatchObject({ ok: false, error: expect.stringContaining("Move these out") });

    await db.delete(userBranchScopes).where(eq(userBranchScopes.branchId, id));
    expect((await transitionBranch(as.mca, id, "archive", "Closing")).ok).toBe(true);
    const again = await transitionBranch(as.mca, id, "reactivate", null);
    expect(again.ok).toBe(false);
  });
});

describe("visibility and editing", () => {
  it("the requester sees their own request; other branch staff do not", async () => {
    const id = await newBranch(as.requester);
    expect(await getBranchDetail(as.requester, id)).not.toBeNull();
    expect(await getBranchDetail(as.ba, id)).toBeNull();
    expect((await listBranches(as.ba, {})).map((b) => b.id)).not.toContain(id);
    expect((await listBranches(as.mca, {})).map((b) => b.id)).toContain(id);
  });

  it("the requester may edit only while pending; Main Center may edit later", async () => {
    const id = await newBranch(as.requester);
    expect(await updateBranchDetails(as.requester, id, { ...details, name: "Renamed" })).toMatchObject({ ok: true, changed: true });
    await transitionBranch(as.mca, id, "approve", null);
    expect((await updateBranchDetails(as.requester, id, { ...details, name: "Again" })).ok).toBe(false);
    expect((await updateBranchDetails(as.mca, id, { ...details, name: "By MC" })).ok).toBe(true);
    expect((await updateBranchDetails(as.ba, id, { ...details, name: "Nope" })).ok).toBe(false);
  });
});

describe("access follows branch status", () => {
  it("only active and suspended branches grant working access", async () => {
    const id = await newBranch(as.requester);
    const teacher = { id: ids.teacher, username: as.teacher.user.username, fullName: "T", isMainCenter: false };
    await db.delete(userBranchScopes).where(eq(userBranchScopes.userId, ids.teacher));
    await fx.assignBranch(ids.teacher, id);

    expect(can(await accessOf(teacher), "students.view", id)).toBe(false); // pending
    await transitionBranch(as.mca, id, "approve", null);
    expect(can(await accessOf(teacher), "students.view", id)).toBe(false); // approved, not active
    await transitionBranch(as.mca, id, "activate", null);
    expect(can(await accessOf(teacher), "students.view", id)).toBe(true);
    await transitionBranch(as.mca, id, "suspend", "Inspection");
    expect(can(await accessOf(teacher), "students.view", id)).toBe(true); // read access stays
  });
});
