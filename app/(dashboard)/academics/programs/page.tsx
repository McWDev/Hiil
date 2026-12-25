import type { Metadata } from "next";
import { Suspense } from "react";
import { Info } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { listPrograms } from "@/src/modules/academics/queries";
import { canManageCalendar } from "@/src/modules/academics/rules";
import { ActionForm } from "@/src/shared/ui/action-form";
import { secondaryButton } from "@/src/shared/ui/form";
import { createProgramAction, updateProgramAction } from "../actions";
import { Field } from "../_components/fields";

export const metadata: Metadata = { title: "Programs · HAMS" };

export default function ProgramsPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <Programs />
    </Suspense>
  );
}

async function Programs() {
  const access = await requirePermission("academics.view");
  const manage = canManageCalendar(access);
  const programs = await listPrograms();

  return (
    <div className="space-y-6">
      {manage ? (
        <section aria-labelledby="new-program" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="new-program" className="mb-4 font-semibold text-slate-900">Add a program</h2>
          <ActionForm action={createProgramAction} submitLabel="Add program" labels={{ code: "Code", name: "Name" }} resetOnSuccess inline>
            <Field id="program-new-code" label="Code" name="code" required maxLength={40} placeholder="e.g. SEC" className="w-36 uppercase" autoCapitalize="characters" />
            <Field id="program-new-name" label="Name" name="name" required maxLength={160} placeholder="e.g. Secondary school" className="min-w-56 flex-1" />
          </ActionForm>
        </section>
      ) : (
        <p className="flex items-start gap-2 rounded-xl bg-white px-4 py-3 text-sm text-slate-700 ring-1 ring-slate-200">
          <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
          Programs are defined by Main Center and shared by every branch.
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white">
        {programs.length === 0 ? (
          <p className="px-5 py-14 text-center text-sm text-slate-600">No programs yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {programs.map((p) => (
              <li key={p.id} className="px-5 py-3.5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    <span className="font-mono text-xs text-slate-500">{p.code}</span>{" "}
                    <span className="font-medium text-slate-900">{p.name}</span>
                    {!p.isActive && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Not offered</span>}
                  </span>
                  <span className="text-slate-500">{p.classes} class{p.classes === 1 ? "" : "es"}</span>
                </div>
                {manage && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs font-medium text-sky-800">Edit program</summary>
                    <div className="mt-2">
                      <ActionForm action={updateProgramAction.bind(null, p.id)} submitLabel="Save program" labels={{ name: "Name" }} buttonClass={`${secondaryButton} px-3 py-2`} inline>
                        <Field id={`program-${p.id}-name`} label="Name" name="name" required maxLength={160} defaultValue={p.name} className="min-w-56 flex-1" />
                        <label className="flex items-center gap-2 pb-2.5 text-sm text-slate-700">
                          <input type="checkbox" name="isActive" defaultChecked={p.isActive} className="h-4 w-4 rounded border-slate-300 text-sky-700" />
                          Offered for new classes
                        </label>
                      </ActionForm>
                    </div>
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
