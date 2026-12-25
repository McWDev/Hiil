import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { auditLogs, branchChangeRequests, branches, userBranchScopes } from "@/src/shared/db/schema";
import { loadAccess } from "@/src/modules/identity/rbac/access";
import type { Access } from "@/src/modules/identity/rbac/policy";
import {
  cancelBranchChange,
  decideBranchChange,
  getBranchChangeRequests,
  requestBranchChange,
} from "@/src/modules/branches/change-requests";
import { transitionBranch, updateBranchDetails } from "@/src/modules/branches/commands";
import { getBranchDetail, listBranches } from "@/src/modules/branches/queries";
import { getApprovalQueue } from "@/src/modules/reporting/branches";
import { uid, userFixtures } from "../support/db-fixtures";

const fx = userFixtures();
const branchIds: string[] = [];
const as: Record<"mca" | "ba" | "otherBa" | "teacher", Access> = {} as never;
const ids: Record<string, string> = {};

type U = { id: string; username: string; fullName: string; isMainCenter: boolean };
const accessOf = (u: U) => loadAccess({ id: u.id, username: u.username, fullName: u.fullName, isMainCenter: u.isMainCenter });
const current = { name: "CR Branch", address: "Old Road 1", phone: "+252 61 111", email: "old@example.test" };

/** A fresh operating branch where `ba` is Branch Admin (and teacher works). */
async function branch(status: "ACTIVE" | "SUSPENDED" | "PENDING_APPROVAL" = "ACTIVE") {
  const [b] = await db.insert(branches).values({ code: `ZZT-CR${uid().toUpperCase()}`, ...current, status }).returning();
  branchIds.push(b!.id);
  await fx.assignBranch(ids.ba!, b!.id);
  await fx.assignBranch(ids.teacher!, b!.id);
  return b!.id;
}
// Access is loaded per call: assignments change as branches are added.
const ba = async () => accessOf(as.ba.user as U);
const teacher = async () => accessOf(as.teacher.user as U);
const ask = async (id: string, over: Partial<typeof current> = {}, reason = "Moved to a new building") =>
  requestBranchChange(await ba(), id, { ...current, ...over }, reason);
const row = async (id: string) => (await db.select().from(branches).where(eq(branches.id, id)))[0]!;

beforeAll(async () => {
  const mca = await fx.createUser({ isMainCenter: true });
  await fx.grantRole(mca.id, "MAIN_CENTER_ADMIN");
  const b = await fx.createUser();
  await fx.grantRole(b.id, "BRANCH_ADMIN");
  const o = await fx.createUser();
  await fx.grantRole(o.id, "BRANCH_ADMIN");
  const t = await fx.createUser();
  await fx.grantRole(t.id, "TEACHER");
  Object.assign(ids, { mca: mca.id, ba: b.id, otherBa: o.id, teacher: t.id });
  as.mca = await accessOf(mca);
  as.ba = await accessOf(b);
  as.otherBa = await accessOf(o);
  as.teacher = await accessOf(t);
});

afterAll(async () => {
  if (branchIds.length) {
    await db.delete(branchChangeRequests).where(inArray(branchChangeRequests.branchId, branchIds));
    await db.delete(auditLogs).where(inArray(auditLogs.branchId, branchIds));
    await db.delete(userBranchScopes).where(inArray(userBranchScopes.branchId, branchIds));
    await db.delete(branches).where(inArray(branches.id, branchIds));
  }
  await fx.cleanup();
});

describe("requesting a change (BR-07)", () => {
  it("records only the changed fields, with old and new values", async () => {
    const id = await branch();
    const r = await ask(id, { name: "CR Branch North", phone: "" });
    expect(r.ok).toBe(true);
    const { open } = await getBranchChangeRequests(id);
    expect(open!.changes).toEqual({ name: { from: "CR Branch", to: "CR Branch North" }, phone: { from: "+252 61 111", to: null } });
    expect(open!.reason).toBe("Moved to a new building");
    expect((await row(id)).name).toBe("CR Branch"); // nothing applied yet
    const audit = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, id), eq(auditLogs.action, "branch.change_requested")));
    expect(audit).toHaveLength(1);
  });

  it("needs a reason and at least one change", async () => {
    const id = await branch();
    const noReason = await ask(id, { name: "X Branch" }, "  ");
    expect(!noReason.ok && noReason.fieldErrors?.reason).toBeTruthy();
    const nothing = await ask(id, {});
    expect(!nothing.ok && nothing.fieldErrors?.name?.[0]).toContain("at least one");
  });

  it("allows one open request per branch", async () => {
    const id = await branch();
    expect((await ask(id, { name: "First change" })).ok).toBe(true);
    expect(await ask(id, { name: "Second change" })).toMatchObject({ ok: false, error: expect.stringContaining("already has a change request") });
  });

  it("is only for the branch's own admins, on operating branches", async () => {
    const id = await branch();
    const other = await requestBranchChange(as.otherBa, id, { ...current, name: "Hijack" }, "x");
    expect(other.ok).toBe(false);
    const t = await requestBranchChange(await teacher(), id, { ...current, name: "Nope" }, "x");
    expect(t.ok).toBe(false);
    const mc = await requestBranchChange(as.mca, id, { ...current, name: "MC edits directly" }, "x");
    expect(mc).toMatchObject({ ok: false, error: "You cannot request changes for this branch." });
    const pending = await branch("PENDING_APPROVAL");
    expect((await ask(pending, { name: "Too early" })).ok).toBe(false);
    const suspended = await branch("SUSPENDED");
    expect((await ask(suspended, { name: "Still allowed" })).ok).toBe(true);
  });
});

describe("deciding a change", () => {
  it("approval applies the change and records the decision", async () => {
    const id = await branch();
    await ask(id, { name: "CR Renamed", email: "NEW@Example.test" });
    const { open } = await getBranchChangeRequests(id);
    expect(await decideBranchChange(await ba(), open!.id, "approve", null)).toMatchObject({ ok: false });
    expect(await decideBranchChange(as.mca, open!.id, "approve", null)).toMatchObject({ ok: true, status: "APPROVED" });
    const b = await row(id);
    expect([b.name, b.email, b.address]).toEqual(["CR Renamed", "new@example.test", "Old Road 1"]);
    const after = await getBranchChangeRequests(id);
    expect(after.open).toBeNull();
    expect(after.past[0]).toMatchObject({ status: "APPROVED" });
    const d = await getBranchDetail(as.mca, id);
    expect(d!.history.map((h) => h.action).slice(0, 2)).toEqual(["branch.change_approved", "branch.change_requested"]);
    expect(await decideBranchChange(as.mca, open!.id, "reject", "late")).toMatchObject({ ok: false, error: expect.stringContaining("already approved") });
  });

  it("rejection needs a reason and keeps the details", async () => {
    const id = await branch();
    await ask(id, { name: "Rejected name" });
    const { open } = await getBranchChangeRequests(id);
    expect((await decideBranchChange(as.mca, open!.id, "reject", "")).ok).toBe(false);
    expect((await decideBranchChange(as.mca, open!.id, "reject", "Name already used")).ok).toBe(true);
    expect((await row(id)).name).toBe("CR Branch");
    expect((await getBranchChangeRequests(id)).past[0]).toMatchObject({ status: "REJECTED", decisionReason: "Name already used" });
    expect((await ask(id, { name: "Try again" })).ok).toBe(true); // a new request is possible
  });

  it("refuses to approve a request made against details that have since changed", async () => {
    const id = await branch();
    await ask(id, { name: "Requested name" });
    await updateBranchDetails(as.mca, id, { ...current, name: "Edited by MC", requestedStartDate: "" });
    const { open } = await getBranchChangeRequests(id);
    const r = await decideBranchChange(as.mca, open!.id, "approve", null);
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("changed after this request") });
    expect((await row(id)).name).toBe("Edited by MC");
  });

  it("only the requester can cancel", async () => {
    const id = await branch();
    await ask(id, { name: "Cancel me" });
    const { open } = await getBranchChangeRequests(id);
    expect((await cancelBranchChange(as.mca, open!.id)).ok).toBe(false);
    expect((await cancelBranchChange(await ba(), open!.id)).ok).toBe(true);
    expect((await getBranchChangeRequests(id)).past[0]).toMatchObject({ status: "CANCELLED" });
  });

  it("archiving the branch closes its open request", async () => {
    const id = await branch();
    await ask(id, { name: "Never applied" });
    await db.delete(userBranchScopes).where(eq(userBranchScopes.branchId, id)); // archive needs an empty branch
    expect((await transitionBranch(as.mca, id, "archive", "Closing")).ok).toBe(true);
    expect((await getBranchChangeRequests(id)).past[0]).toMatchObject({ status: "CANCELLED", decisionReason: "Branch archived" });
  });
});

describe("where Main Center sees requests", () => {
  it("in the dashboard queue and the branch list", async () => {
    const id = await branch();
    await ask(id, { phone: "+252 61 999" });
    const q = await getApprovalQueue(as.mca, 500);
    expect(q!.items.find((i) => i.kind === "change" && i.href === `/branches/${id}`)).toMatchObject({ fields: ["phone"] });
    expect((await listBranches(as.mca, {})).find((b) => b.id === id)?.pendingChange).toBe(true);
    expect(await getApprovalQueue(await ba())).toBeNull();
  });
});
