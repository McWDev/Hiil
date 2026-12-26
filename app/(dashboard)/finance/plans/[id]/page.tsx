import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Info } from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { getFeePlan, listFeeCategories } from "@/src/modules/finance/queries";
import { fmtMoney, fromCents } from "@/src/modules/finance/rules";
import { institution } from "@/src/shared/config";
import { ActionForm } from "@/src/shared/ui/action-form";
import { secondaryButton } from "@/src/shared/ui/form";
import { Field, Select, fmtDay } from "@/app/(dashboard)/academics/_components/fields";
import { addPlanItemAction, deleteFeePlanAction, generateChargesAction, removePlanItemAction, updatePlanItemAction } from "../../actions";

export const metadata: Metadata = { title: "Fee plan · HAMS" };

const smallButton = `${secondaryButton} px-3 py-2`;
const LABELS = { feeCategoryId: "Fee", amount: "Amount", dueDate: "Due date", classId: "Classes" };

export default function PlanPage({ params }: PageProps<"/finance/plans/[id]">) {
  return (
    <div className="space-y-6">
      <Link href="/finance/plans" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-sky-800">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Fee plans
      </Link>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
        <PlanView params={params} />
      </Suspense>
    </div>
  );
}

async function PlanView({ params }: { params: PageProps<"/finance/plans/[id]">["params"] }) {
  const access = await requireAccess();
  const { id } = await params;
  const p = await getFeePlan(access, id);
  if (!p) notFound();
  const cur = institution.currency;
  const categories = p.canManage ? (await listFeeCategories({ activeOnly: true })).filter((k) => !p.items.some((i) => i.categoryCode === k.code)) : [];
  const issued = p.items.reduce((t, i) => t + i.charges, 0);

  return (
    <>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">{p.plan.name}</h1>
            <p className="mt-1 text-sm text-slate-600">
              {p.branch.name} <span className="font-mono text-xs">{p.branch.code}</span> · {p.year.name} · {p.term.name}
            </p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-semibold tabular-nums text-slate-900">{fmtMoney(p.totalCents, cur)}</p>
            <p className="text-xs text-slate-500">per student · {issued} charge{issued === 1 ? "" : "s"} issued</p>
          </div>
        </div>
        {p.year.status === "CLOSED" && (
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
            <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" /> {p.year.name} is closed, so this plan is read-only.
          </p>
        )}
      </section>

      <section aria-labelledby="fees-heading" className="rounded-2xl border border-slate-200 bg-white">
        <h2 id="fees-heading" className="border-b border-slate-100 px-5 py-4 font-semibold text-slate-900 sm:px-6">Fees</h2>
        {p.items.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-600">No fees yet{p.canManage ? ". Add them below." : "."}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {p.items.map((i) => (
              <li key={i.id} className="px-5 py-3 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    <span className="font-medium text-slate-900">{i.categoryName}</span> <span className="font-mono text-xs text-slate-500">{i.categoryCode}</span>
                    <span className="block text-xs text-slate-500">{i.dueDate ? `due ${fmtDay(i.dueDate)}` : "no due date"} · {i.charges} charged</span>
                  </span>
                  <span className="font-medium tabular-nums text-slate-900">{fmtMoney(i.amountCents, cur)}</span>
                </div>
                {p.canManage && i.charges === 0 && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs font-medium text-sky-800">Edit fee</summary>
                    <div className="mt-2 space-y-2">
                      <ActionForm action={updatePlanItemAction.bind(null, i.id)} submitLabel="Save" labels={LABELS} buttonClass={smallButton} inline>
                        <Field id={`item-${i.id}-amount`} label={`Amount (${cur})`} name="amount" inputMode="decimal" required defaultValue={fromCents(i.amountCents)} className="w-36" />
                        <Field id={`item-${i.id}-due`} label="Due date" name="dueDate" type="date" defaultValue={i.dueDate ?? ""} className="w-44" />
                      </ActionForm>
                      <ActionForm action={removePlanItemAction.bind(null, i.id)} submitLabel="Remove fee" buttonClass={smallButton} className="">
                        <span className="sr-only">Remove {i.categoryName}</span>
                      </ActionForm>
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
        {p.canManage && (
          <div className="border-t border-slate-100 px-5 py-4 sm:px-6">
            {categories.length === 0 ? (
              <p className="text-sm text-slate-600">Every active fee category is in this plan. Main Center adds categories under Fee categories.</p>
            ) : (
              <ActionForm action={addPlanItemAction.bind(null, p.plan.id)} submitLabel="Add fee" labels={LABELS} resetOnSuccess inline>
                <Select id="item-new-cat" label="Fee" name="feeCategoryId" required placeholder="Choose…" options={categories.map((k) => ({ value: k.id, label: k.name }))} />
                <Field id="item-new-amount" label={`Amount (${cur})`} name="amount" inputMode="decimal" required className="w-36" />
                <Field id="item-new-due" label="Due date" name="dueDate" type="date" min={p.term.startsOn} className="w-44" />
              </ActionForm>
            )}
          </div>
        )}
      </section>

      {p.canManage && p.items.length > 0 && (
        <section aria-labelledby="charge-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="charge-heading" className="font-semibold text-slate-900">Charge students</h2>
          <p className="mb-3 mt-1 text-sm text-slate-600">
            Every active student placed in the ticked classes during {p.term.name} gets these fees. Students who already have them are skipped, so you can run it again for late joiners.
          </p>
          {p.classes.length === 0 ? (
            <p className="text-sm text-slate-600">This branch has no classes in {p.year.name}.</p>
          ) : (
            <ActionForm action={generateChargesAction.bind(null, p.plan.id)} submitLabel="Charge the ticked classes" labels={LABELS}>
              <fieldset>
                <legend className="sr-only">Classes</legend>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {p.classes.map((c) => (
                    <label key={c.id} className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm ring-1 ring-slate-200 hover:bg-sky-50/60">
                      <input type="checkbox" name="classId" value={c.id} className="h-4 w-4 rounded border-slate-300 text-emerald-700" />
                      <span>
                        {c.name}
                        {c.charged > 0 && <span className="block text-xs text-slate-500">{c.charged} student{c.charged === 1 ? "" : "s"} already charged</span>}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </ActionForm>
          )}
        </section>
      )}

      {p.canManage && issued === 0 && (
        <ActionForm action={deleteFeePlanAction.bind(null, p.plan.id)} submitLabel="Remove this plan" buttonClass={smallButton} className="">
          <span className="sr-only">Remove {p.plan.name}</span>
        </ActionForm>
      )}
    </>
  );
}
