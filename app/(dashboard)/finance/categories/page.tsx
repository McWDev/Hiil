import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { listFeeCategories } from "@/src/modules/finance/queries";
import { canManageFeeCategories, financeScope } from "@/src/modules/finance/rules";
import { ActionForm } from "@/src/shared/ui/action-form";
import { secondaryButton } from "@/src/shared/ui/form";
import { Field } from "@/app/(dashboard)/academics/_components/fields";
import { createFeeCategoryAction, updateFeeCategoryAction } from "../actions";

export const metadata: Metadata = { title: "Fee categories · HAMS" };

const LABELS = { code: "Code", name: "Name" };

export default function CategoriesPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <Categories />
    </Suspense>
  );
}

async function Categories() {
  const access = await requireAccess();
  const scope = financeScope(access);
  if (scope !== "all" && scope.length === 0) forbidden();
  const canManage = canManageFeeCategories(access);
  const rows = await listFeeCategories();

  return (
    <div className="space-y-6">
      {canManage && (
        <section aria-labelledby="new-cat" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="new-cat" className="font-semibold text-slate-900">New fee category</h2>
          <p className="mb-4 mt-1 text-sm text-slate-600">Categories are shared by every branch (e.g. Tuition, Registration, Exam fee, Uniform). Each branch sets its own amounts in its fee plans.</p>
          <ActionForm action={createFeeCategoryAction} submitLabel="Add category" labels={LABELS} resetOnSuccess inline>
            <Field id="cat-code" label="Code" name="code" required maxLength={40} placeholder="TUITION" className="w-40" />
            <Field id="cat-name" label="Name" name="name" required maxLength={120} placeholder="Tuition fee" className="min-w-52 flex-1" />
          </ActionForm>
        </section>
      )}
      <section aria-labelledby="cat-list" className="rounded-2xl border border-slate-200 bg-white">
        <h2 id="cat-list" className="border-b border-slate-100 px-5 py-4 font-semibold text-slate-900 sm:px-6">Fee categories</h2>
        {rows.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-600">No fee categories yet{canManage ? "." : ". Main Center adds them."}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((k) => (
              <li key={k.id} className="px-5 py-3 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    <span className={`font-medium ${k.isActive ? "text-slate-900" : "text-slate-500"}`}>{k.name}</span> <span className="font-mono text-xs text-slate-500">{k.code}</span>
                    {!k.isActive && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Not in use</span>}
                  </span>
                  <span className="text-xs text-slate-500">{k.charges} charge{k.charges === 1 ? "" : "s"}</span>
                </div>
                {canManage && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs font-medium text-sky-800">Edit</summary>
                    <ActionForm action={updateFeeCategoryAction.bind(null, k.id)} submitLabel="Save" labels={LABELS} buttonClass={`${secondaryButton} px-3 py-2`} inline>
                      <Field id={`cat-${k.id}-name`} label="Name" name="name" required maxLength={120} defaultValue={k.name} className="min-w-52 flex-1" />
                      <label className="flex items-center gap-2 pb-2.5 text-sm text-slate-700">
                        <input type="checkbox" name="isActive" defaultChecked={k.isActive} className="h-4 w-4 rounded border-slate-300 text-emerald-700" /> In use
                      </label>
                    </ActionForm>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
