import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { ListChecks } from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { listAcademicYears } from "@/src/modules/academics/queries";
import { listOpenTerms } from "@/src/modules/exams/queries";
import { listFeePlans, listFinanceBranches } from "@/src/modules/finance/queries";
import { financeScope, fmtMoney, toCents } from "@/src/modules/finance/rules";
import { institution } from "@/src/shared/config";
import { ActionForm } from "@/src/shared/ui/action-form";
import { SuccessAlert, inputClass } from "@/src/shared/ui/form";
import { Field, Select } from "@/app/(dashboard)/academics/_components/fields";
import { createFeePlanAction } from "../actions";

export const metadata: Metadata = { title: "Fee plans · HAMS" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default function PlansPage({ searchParams }: PageProps<"/finance/plans">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <Plans searchParams={searchParams} />
    </Suspense>
  );
}

async function Plans({ searchParams }: { searchParams: PageProps<"/finance/plans">["searchParams"] }) {
  const access = await requireAccess();
  const scope = financeScope(access);
  if (scope !== "all" && scope.length === 0) forbidden();
  const sp = await searchParams;
  const [branchList, years, openTerms] = await Promise.all([listFinanceBranches(access), listAcademicYears(), listOpenTerms()]);
  const current = years.find((y) => y.status === "ACTIVE") ?? years.find((y) => y.status === "PLANNED");
  const yearId = one(sp.year) === "all" ? undefined : years.some((y) => y.id === one(sp.year)) ? one(sp.year) : current?.id;
  const branchId = branchList.some((b) => b.id === one(sp.branch)) ? one(sp.branch) : undefined;
  const plans = await listFeePlans(access, { branchId, yearId });
  const manageable = branchList.filter((b) => b.canManage);
  const showBranch = branchList.length > 1;
  const cur = institution.currency;

  return (
    <div className="space-y-6">
      {sp.deleted && <SuccessAlert>The fee plan was removed.</SuccessAlert>}
      {manageable.length > 0 && (
        <section aria-labelledby="new-plan" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="new-plan" className="font-semibold text-slate-900">New fee plan</h2>
          <p className="mb-4 mt-1 text-sm text-slate-600">A fee plan lists the fees for a term (e.g. tuition and exam fee, with due dates). You then charge it to whole classes.</p>
          {openTerms.length === 0 ? (
            <p className="text-sm text-slate-600">Main Center must add a term to the academic calendar first.</p>
          ) : (
            <ActionForm action={createFeePlanAction} submitLabel="Create plan" labels={{ branchId: "Branch", termId: "Term", name: "Plan name" }} inline>
              {manageable.length === 1 ? (
                <input type="hidden" name="branchId" value={manageable[0]!.id} />
              ) : (
                <Select id="plan-branch" label="Branch" name="branchId" required placeholder="Choose…" options={manageable.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` }))} />
              )}
              <Select id="plan-term" label="Term" name="termId" required placeholder="Choose…" options={openTerms.map((t) => ({ value: t.id, label: `${t.yearName} · ${t.name}` }))} />
              <Field id="plan-name" label="Plan name" name="name" required maxLength={120} placeholder="e.g. Term 1 fees" className="min-w-52 flex-1" />
            </ActionForm>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white">
        <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
          {showBranch && (
            <div>
              <label htmlFor="pl-branch" className="mb-1.5 block text-xs font-medium text-slate-600">Branch</label>
              <select id="pl-branch" name="branch" defaultValue={branchId ?? ""} className={`${inputClass} w-auto`}>
                <option value="">All branches</option>
                {branchList.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="pl-year" className="mb-1.5 block text-xs font-medium text-slate-600">Academic year</label>
            <select id="pl-year" name="year" defaultValue={yearId ?? "all"} className={`${inputClass} w-auto`}>
              <option value="all">All years</option>
              {years.map((y) => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
            </select>
          </div>
          <button type="submit" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Show</button>
        </form>
        {plans.length === 0 ? (
          <div className="px-5 py-14 text-center text-sm text-slate-600">
            <ListChecks aria-hidden className="mx-auto mb-2 h-6 w-6 text-slate-400" />
            No fee plans {yearId ? "in this year" : "yet"}.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {plans.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-sm sm:px-6">
                <span>
                  <Link href={`/finance/plans/${p.id}`} className="font-medium text-sky-800 underline-offset-2 hover:underline">{p.name}</Link>
                  <span className="block text-xs text-slate-500">
                    {showBranch && `${p.branchName} · `}{p.yearName} · {p.termName} · {p.items} fee{p.items === 1 ? "" : "s"}
                  </span>
                </span>
                <span className="text-right">
                  <span className="font-medium tabular-nums text-slate-900">{fmtMoney(toCents(p.total), cur)}</span>
                  <span className="block text-xs text-slate-500">{p.charges} charge{p.charges === 1 ? "" : "s"} issued</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
