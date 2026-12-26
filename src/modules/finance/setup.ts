import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import * as z from "zod";
import { db } from "@/src/shared/db/client";
import {
  academicYears,
  branches,
  classSections,
  feeCategories,
  feePlanItems,
  feePlans,
  studentCharges,
  students,
  terms,
} from "@/src/shared/db/schema";
import { recordAudit } from "@/src/shared/audit/audit";
import { institution } from "@/src/shared/config";
import type { Access } from "@/src/modules/identity/rbac/policy";
import { termRoster } from "@/src/modules/exams/marks";
import { canManageCharges, canManageFeeCategories, canViewFinance, fromCents, parseMoney } from "./rules";

/**
 * Fee setup (FUNCTIONAL_REQUIREMENTS §7): institution-wide fee categories (Main
 * Center) and per-branch fee plans for a term, from which charges are generated
 * for the students of chosen classes. Each use case re-checks permission inside its
 * transaction and audits in the same transaction.
 */

export type FinanceFieldErrors = Partial<Record<string, string[]>>;
export type FinanceResult<T extends object = object> = ({ ok: true } & T) | { ok: false; error?: string; fieldErrors?: FinanceFieldErrors };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export const fail = (error: string) => ({ ok: false as const, error });
export const fieldFail = (field: string, message: string) => ({ ok: false as const, fieldErrors: { [field]: [message] } });
export const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const unique = (e: unknown) => (e as { cause?: { code?: string } }).cause?.code === "23505";
const CENTRAL = "Only Main Center can change fee categories.";
const NO_PLAN = "This fee plan does not exist or is outside your access.";

function parse<T extends z.ZodType>(schema: T, input: unknown): { data: z.output<T> } | { errors: FinanceFieldErrors } {
  const r = schema.safeParse(input);
  return r.success ? { data: r.data } : { errors: z.flattenError(r.error).fieldErrors as FinanceFieldErrors };
}

/** A money field: cents, or a field error. */
export function money(raw: string, field: string, opts: { required?: boolean; allowZero?: boolean } = {}) {
  const m = parseMoney(raw, opts);
  if (m === null) return opts.required === false ? { cents: 0 } : { error: fieldFail(field, "Enter the amount.") };
  if (typeof m === "object") return { error: fieldFail(field, m.error) };
  return { cents: m };
}

export const optionalDay = z.union([z.literal(""), z.iso.date({ error: "Use a valid date." })]).transform((v) => v || null);

/* ------------------------------------------------------------------ */
/* Fee categories                                                     */
/* ------------------------------------------------------------------ */

const CategorySchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9-]{0,38}[A-Z0-9]$/, { error: "Use 2–40 capital letters, digits or dashes, e.g. TUITION." }),
  name: z.string().trim().min(2, { error: "Enter a name." }).max(120, { error: "Too long." }),
});

export async function createFeeCategory(access: Access, input: { code: string; name: string }): Promise<FinanceResult<{ categoryId: string }>> {
  if (!canManageFeeCategories(access)) return fail(CENTRAL);
  const p = parse(CategorySchema, input);
  if ("errors" in p) return { ok: false, fieldErrors: p.errors };
  try {
    return await db.transaction(async (tx) => {
      const [c] = await tx.insert(feeCategories).values(p.data).returning({ id: feeCategories.id });
      await recordAudit({ action: "fee_category.created", entityType: "fee_category", entityId: c!.id, actorUserId: access.user.id, metadata: p.data }, tx);
      return { ok: true, categoryId: c!.id } as const;
    });
  } catch (e) {
    if (unique(e)) return fieldFail("code", "A fee category with this code already exists.");
    throw e;
  }
}

export async function updateFeeCategory(access: Access, id: string, input: { name: string; isActive: boolean }): Promise<FinanceResult> {
  if (!canManageFeeCategories(access)) return fail(CENTRAL);
  const p = parse(CategorySchema.pick({ name: true }), { name: input.name });
  if ("errors" in p) return { ok: false, fieldErrors: p.errors };
  if (!isUuid(id)) return fail("Fee category not found.");
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(feeCategories).where(eq(feeCategories.id, id)).for("update");
    if (!c) return fail("Fee category not found.");
    if (c.name === p.data.name && c.isActive === input.isActive) return { ok: true } as const;
    await tx.update(feeCategories).set({ name: p.data.name, isActive: input.isActive }).where(eq(feeCategories.id, id));
    await recordAudit(
      {
        action: "fee_category.updated",
        entityType: "fee_category",
        entityId: id,
        actorUserId: access.user.id,
        metadata: { before: { name: c.name, isActive: c.isActive }, after: { name: p.data.name, isActive: input.isActive } },
      },
      tx,
    );
    return { ok: true } as const;
  });
}

/* ------------------------------------------------------------------ */
/* Fee plans                                                          */
/* ------------------------------------------------------------------ */

const PlanSchema = z.object({ name: z.string().trim().min(2, { error: "Enter the plan name." }).max(120, { error: "Too long." }) });

export async function createFeePlan(access: Access, input: { branchId: string; termId: string; name: string }): Promise<FinanceResult<{ planId: string }>> {
  const p = parse(PlanSchema, input);
  const errors: FinanceFieldErrors = "errors" in p ? { ...p.errors } : {};
  if (!isUuid(input.branchId)) errors.branchId = ["Choose the branch."];
  if (!isUuid(input.termId)) errors.termId = ["Choose the term."];
  if ("errors" in p || Object.keys(errors).length) return { ok: false, fieldErrors: errors };
  try {
    return await db.transaction(async (tx) => {
      const [b] = await tx.select().from(branches).where(eq(branches.id, input.branchId)).for("share");
      if (!b || !canManageCharges(access, b)) return fieldFail("branchId", "You cannot set fees in this branch. It must be active and one of yours.");
      const [t] = await tx
        .select({ id: terms.id, name: terms.name, yearStatus: academicYears.status })
        .from(terms)
        .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
        .where(eq(terms.id, input.termId));
      if (!t) return fieldFail("termId", "Choose the term.");
      if (t.yearStatus === "CLOSED") return fieldFail("termId", "This term belongs to a closed year.");
      const [plan] = await tx.insert(feePlans).values({ branchId: b.id, termId: t.id, name: p.data.name, createdBy: access.user.id }).returning({ id: feePlans.id });
      await recordAudit(
        { action: "fee_plan.created", entityType: "fee_plan", entityId: plan!.id, branchId: b.id, actorUserId: access.user.id, metadata: { name: p.data.name, term: t.name } },
        tx,
      );
      return { ok: true, planId: plan!.id } as const;
    });
  } catch (e) {
    if (unique(e)) return fieldFail("name", "This branch already has a fee plan with that name for this term.");
    throw e;
  }
}

/** Locks a plan with its branch and term after checking the viewer may change it. */
async function lockPlan(tx: Tx, access: Access, planId: string) {
  if (!isUuid(planId)) return { error: NO_PLAN } as const;
  const [row] = await tx
    .select({
      plan: feePlans,
      branch: { id: branches.id, code: branches.code, status: branches.status },
      term: { id: terms.id, name: terms.name, startsOn: terms.startsOn, endsOn: terms.endsOn, yearId: terms.academicYearId },
      yearStatus: academicYears.status,
    })
    .from(feePlans)
    .innerJoin(branches, eq(branches.id, feePlans.branchId))
    .innerJoin(terms, eq(terms.id, feePlans.termId))
    .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
    .where(eq(feePlans.id, planId))
    .for("update", { of: feePlans });
  if (!row || !canViewFinance(access, row.branch.id)) return { error: NO_PLAN } as const;
  if (!canManageCharges(access, row.branch)) return { error: row.branch.status !== "ACTIVE" ? "The branch is not active." : "You cannot change fees in this branch." } as const;
  if (row.yearStatus === "CLOSED") return { error: "This plan belongs to a closed year." } as const;
  return row;
}

const chargesOfItem = async (tx: Tx, itemId: string) =>
  (await tx.select({ n: sql<number>`count(*)::int` }).from(studentCharges).where(eq(studentCharges.feePlanItemId, itemId)))[0]?.n ?? 0;

export async function addPlanItem(access: Access, planId: string, input: { feeCategoryId: string; amount: string; dueDate: string }): Promise<FinanceResult> {
  const amount = money(input.amount, "amount");
  if ("error" in amount) return amount.error!;
  const due = optionalDay.safeParse(input.dueDate);
  if (!due.success) return fieldFail("dueDate", "Use a valid date.");
  if (!isUuid(input.feeCategoryId)) return fieldFail("feeCategoryId", "Choose the fee category.");
  try {
    return await db.transaction(async (tx) => {
      const l = await lockPlan(tx, access, planId);
      if ("error" in l) return fail(l.error!);
      const [cat] = await tx.select().from(feeCategories).where(eq(feeCategories.id, input.feeCategoryId));
      if (!cat || !cat.isActive) return fieldFail("feeCategoryId", "Choose an active fee category.");
      await tx.insert(feePlanItems).values({ planId, feeCategoryId: cat.id, amount: fromCents(amount.cents), dueDate: due.data });
      await recordAudit(
        { action: "fee_plan.item_added", entityType: "fee_plan", entityId: planId, branchId: l.branch.id, actorUserId: access.user.id, metadata: { category: cat.code, amount: fromCents(amount.cents), dueDate: due.data } },
        tx,
      );
      return { ok: true } as const;
    });
  } catch (e) {
    if (unique(e)) return fieldFail("feeCategoryId", "This plan already has that fee.");
    throw e;
  }
}

/** Amount and due date can change only while no charges were generated from the item. */
export async function updatePlanItem(access: Access, itemId: string, input: { amount: string; dueDate: string }): Promise<FinanceResult> {
  const amount = money(input.amount, "amount");
  if ("error" in amount) return amount.error!;
  const due = optionalDay.safeParse(input.dueDate);
  if (!due.success) return fieldFail("dueDate", "Use a valid date.");
  if (!isUuid(itemId)) return fail("Fee not found.");
  return db.transaction(async (tx) => {
    const [item] = await tx.select().from(feePlanItems).where(eq(feePlanItems.id, itemId)).for("update");
    if (!item) return fail("Fee not found.");
    const l = await lockPlan(tx, access, item.planId);
    if ("error" in l) return fail(l.error!);
    if ((await chargesOfItem(tx, itemId)) > 0) return fail("Charges were already generated from this fee. Change those charges instead.");
    await tx.update(feePlanItems).set({ amount: fromCents(amount.cents), dueDate: due.data }).where(eq(feePlanItems.id, itemId));
    await recordAudit(
      {
        action: "fee_plan.item_updated",
        entityType: "fee_plan",
        entityId: item.planId,
        branchId: l.branch.id,
        actorUserId: access.user.id,
        metadata: { itemId, before: { amount: item.amount, dueDate: item.dueDate }, after: { amount: fromCents(amount.cents), dueDate: due.data } },
      },
      tx,
    );
    return { ok: true } as const;
  });
}

export async function removePlanItem(access: Access, itemId: string): Promise<FinanceResult> {
  if (!isUuid(itemId)) return fail("Fee not found.");
  return db.transaction(async (tx) => {
    const [item] = await tx.select().from(feePlanItems).where(eq(feePlanItems.id, itemId)).for("update");
    if (!item) return fail("Fee not found.");
    const l = await lockPlan(tx, access, item.planId);
    if ("error" in l) return fail(l.error!);
    if ((await chargesOfItem(tx, itemId)) > 0) return fail("Charges were already generated from this fee, so it can't be removed.");
    await tx.delete(feePlanItems).where(eq(feePlanItems.id, itemId));
    await recordAudit({ action: "fee_plan.item_removed", entityType: "fee_plan", entityId: item.planId, branchId: l.branch.id, actorUserId: access.user.id, metadata: { itemId } }, tx);
    return { ok: true } as const;
  });
}

export async function deleteFeePlan(access: Access, planId: string): Promise<FinanceResult> {
  return db.transaction(async (tx) => {
    const l = await lockPlan(tx, access, planId);
    if ("error" in l) return fail(l.error!);
    const [n] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(studentCharges)
      .innerJoin(feePlanItems, eq(feePlanItems.id, studentCharges.feePlanItemId))
      .where(eq(feePlanItems.planId, planId));
    if ((n?.n ?? 0) > 0) return fail("Charges were generated from this plan, so it can't be removed.");
    await tx.delete(feePlans).where(eq(feePlans.id, planId));
    await recordAudit({ action: "fee_plan.deleted", entityType: "fee_plan", entityId: planId, branchId: l.branch.id, actorUserId: access.user.id, metadata: { name: l.plan.name } }, tx);
    return { ok: true } as const;
  });
}

/**
 * Charges every active student of the chosen classes (placed in the class during the
 * plan's term, still in the plan's branch) one charge per plan fee. Students already
 * charged for a fee are skipped, so running it again only fills the gaps.
 */
export async function generateCharges(access: Access, planId: string, classIds: string[]): Promise<FinanceResult<{ created: number; students: number }>> {
  const wanted = [...new Set(classIds.filter(isUuid))].slice(0, 200);
  if (!wanted.length) return fieldFail("classId", "Tick at least one class.");
  return db.transaction(async (tx) => {
    const l = await lockPlan(tx, access, planId);
    if ("error" in l) return fail(l.error!);
    const items = await tx
      .select({ id: feePlanItems.id, categoryId: feePlanItems.feeCategoryId, amount: feePlanItems.amount, dueDate: feePlanItems.dueDate, categoryName: feeCategories.name })
      .from(feePlanItems)
      .innerJoin(feeCategories, eq(feeCategories.id, feePlanItems.feeCategoryId))
      .where(eq(feePlanItems.planId, planId));
    if (!items.length) return fail("Add at least one fee to the plan first.");
    const classes = await tx
      .select({ id: classSections.id })
      .from(classSections)
      .where(and(inArray(classSections.id, wanted), eq(classSections.branchId, l.branch.id), eq(classSections.academicYearId, l.term.yearId)));
    if (classes.length !== wanted.length) return fieldFail("classId", "Choose classes of this branch and year.");

    const ids = new Set<string>();
    for (const c of classes) for (const r of await termRoster(tx, c.id, l.term)) ids.add(r.studentId);
    const eligible = ids.size
      ? (
          await tx
            .select({ id: students.id })
            .from(students)
            .where(and(inArray(students.id, [...ids]), eq(students.status, "ACTIVE"), eq(students.branchId, l.branch.id)))
        ).map((s) => s.id)
      : [];
    if (!eligible.length) return { ok: true, created: 0, students: 0 } as const;

    const created = await tx
      .insert(studentCharges)
      .values(
        eligible.flatMap((studentId) =>
          items.map((it) => ({
            studentId,
            branchId: l.branch.id,
            feeCategoryId: it.categoryId,
            amount: it.amount,
            currency: institution.currency,
            dueDate: it.dueDate,
            description: `${it.categoryName} · ${l.term.name}`,
            termId: l.term.id,
            feePlanItemId: it.id,
            createdBy: access.user.id,
          })),
        ),
      )
      .onConflictDoNothing()
      .returning({ id: studentCharges.id, studentId: studentCharges.studentId });
    const charged = new Set(created.map((c) => c.studentId)).size;
    if (created.length) {
      await recordAudit(
        {
          action: "fee_plan.charges_generated",
          entityType: "fee_plan",
          entityId: planId,
          branchId: l.branch.id,
          actorUserId: access.user.id,
          metadata: { name: l.plan.name, classes: classes.length, students: charged, charges: created.length },
        },
        tx,
      );
    }
    return { ok: true, created: created.length, students: charged } as const;
  });
}
