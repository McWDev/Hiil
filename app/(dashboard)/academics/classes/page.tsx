import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Info, School } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { listAcademicYears, listClassBranches, listClassSections, listPrograms } from "@/src/modules/academics/queries";
import { canManageClasses } from "@/src/modules/academics/rules";
import { ActionForm } from "@/src/shared/ui/action-form";
import { inputClass, secondaryButton } from "@/src/shared/ui/form";
import { createClassAction, deleteClassAction, updateClassAction } from "../actions";
import { Field, Select } from "../_components/fields";

export const metadata: Metadata = { title: "Classes · HAMS" };

const CLASS_LABELS = { name: "Class name", programId: "Program", capacity: "Capacity", branchId: "Branch", academicYearId: "Academic year" };
const smallButton = `${secondaryButton} px-3 py-2`;

export default function ClassesPage({ searchParams }: PageProps<"/academics/classes">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <Classes searchParams={searchParams} />
    </Suspense>
  );
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

async function Classes({ searchParams }: { searchParams: PageProps<"/academics/classes">["searchParams"] }) {
  const access = await requirePermission("academics.view");
  const sp = await searchParams;
  const [branchList, years, programs] = await Promise.all([listClassBranches(access), listAcademicYears(), listPrograms()]);
  const branchId = branchList.some((b) => b.id === one(sp.branch)) ? one(sp.branch) : undefined;
  const defaultYear = years.find((y) => y.status === "ACTIVE") ?? years.find((y) => y.status === "PLANNED");
  const yearId = one(sp.year) === "all" ? undefined : years.some((y) => y.id === one(sp.year)) ? one(sp.year) : defaultYear?.id;
  const rows = await listClassSections(access, { branchId, yearId });

  const manageable = branchList.filter((b) => canManageClasses(access, b));
  const openYears = years.filter((y) => y.status !== "CLOSED");
  const activePrograms = programs.filter((p) => p.isActive);
  const programOptions = activePrograms.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }));
  const showBranch = branchList.length > 1;

  return (
    <div className="space-y-6">
      {manageable.length > 0 && openYears.length > 0 ? (
        <section aria-labelledby="new-class" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="new-class" className="mb-4 font-semibold text-slate-900">Add a class</h2>
          <ActionForm action={createClassAction} submitLabel="Add class" labels={CLASS_LABELS} resetOnSuccess inline>
            {manageable.length === 1 ? (
              <input type="hidden" name="branchId" value={manageable[0]!.id} />
            ) : (
              <Select id="class-new-branch" label="Branch" name="branchId" required placeholder="Choose…" defaultValue={branchId}
                options={manageable.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` }))} />
            )}
            <Select id="class-new-year" label="Academic year" name="academicYearId" required defaultValue={defaultYear?.status !== "CLOSED" ? defaultYear?.id : undefined}
              options={openYears.map((y) => ({ value: y.id, label: y.name }))} />
            <Select id="class-new-program" label="Program" name="programId" placeholder="No program" options={programOptions} />
            <Field id="class-new-name" label="Class name" name="name" required maxLength={120} placeholder="e.g. Grade 7 A" className="min-w-44 flex-1" />
            <Field id="class-new-capacity" label="Capacity" name="capacity" type="number" min={1} max={1000} placeholder="Optional" className="w-28" />
          </ActionForm>
          {manageable.length === 1 && <p className="mt-3 text-xs text-slate-500">Adding to {manageable[0]!.name}.</p>}
        </section>
      ) : manageable.length > 0 ? (
        <p className="flex items-start gap-2 rounded-xl bg-white px-4 py-3 text-sm text-slate-700 ring-1 ring-slate-200">
          <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
          Main Center must add an academic year before classes can be created.
        </p>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white">
        <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
          {showBranch && (
            <div>
              <label htmlFor="f-branch" className="mb-1.5 block text-xs font-medium text-slate-600">Branch</label>
              <select id="f-branch" name="branch" defaultValue={branchId ?? ""} className={`${inputClass} w-auto`}>
                <option value="">All branches</option>
                {branchList.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="f-year" className="mb-1.5 block text-xs font-medium text-slate-600">Academic year</label>
            <select id="f-year" name="year" defaultValue={yearId ?? "all"} className={`${inputClass} w-auto`}>
              <option value="all">All years</option>
              {years.map((y) => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
            </select>
          </div>
          <button type="submit" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Show</button>
        </form>

        {rows.length === 0 ? (
          <div className="px-5 py-14 text-center text-sm text-slate-600">
            <School aria-hidden className="mx-auto mb-2 h-6 w-6 text-slate-400" />
            No classes {yearId ? "in this year" : "yet"}.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((c) => (
              <li key={c.id} className="px-5 py-3.5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    <Link href={`/academics/classes/${c.id}`} className="font-medium text-sky-800 hover:underline">{c.name}</Link>
                    {c.programCode && <span className="ml-2 text-slate-500">{c.programName}</span>}
                    <span className="block text-xs text-slate-500">
                      {showBranch && `${c.branchName} · `}{c.yearName}
                    </span>
                  </span>
                  <span className="text-slate-600 tabular-nums">
                    {c.enrolled}{c.capacity ? ` / ${c.capacity}` : ""} enrolled
                  </span>
                </div>
                {c.canManage && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs font-medium text-sky-800">Edit class</summary>
                    <div className="mt-2 space-y-3">
                      <ActionForm action={updateClassAction.bind(null, c.id)} submitLabel="Save class" labels={CLASS_LABELS} buttonClass={smallButton} inline>
                        <Field id={`class-${c.id}-name`} label="Class name" name="name" required maxLength={120} defaultValue={c.name} className="min-w-44 flex-1" />
                        <Select id={`class-${c.id}-program`} label="Program" name="programId" placeholder="No program" defaultValue={c.programId}
                          options={[
                            ...programOptions,
                            ...(c.programId && !activePrograms.some((p) => p.id === c.programId)
                              ? [{ value: c.programId, label: `${c.programCode} · ${c.programName} (not offered)` }]
                              : []),
                          ]} />
                        <Field id={`class-${c.id}-capacity`} label="Capacity" name="capacity" type="number" min={1} max={1000} defaultValue={c.capacity ?? ""} className="w-28" />
                      </ActionForm>
                      {c.enrolled === 0 && (
                        <ActionForm action={deleteClassAction.bind(null, c.id)} submitLabel="Remove class" buttonClass={smallButton} className="">
                          <span className="sr-only">Remove {c.name}</span>
                        </ActionForm>
                      )}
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
