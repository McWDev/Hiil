import type { Metadata } from "next";
import { Suspense } from "react";
import { BookMarked, Info } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { listCourses } from "@/src/modules/academics/queries";
import { canManageCalendar } from "@/src/modules/academics/rules";
import { ActionForm } from "@/src/shared/ui/action-form";
import { inputClass, secondaryButton } from "@/src/shared/ui/form";
import { createCourseAction, deleteCourseAction, updateCourseAction } from "../actions";
import { Field } from "../_components/fields";

export const metadata: Metadata = { title: "Courses · HAMS" };

const LABELS = { code: "Code", name: "Course name", description: "Description" };
const smallButton = `${secondaryButton} px-3 py-2`;

export default function CoursesPage({ searchParams }: PageProps<"/academics/courses">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <Courses searchParams={searchParams} />
    </Suspense>
  );
}

async function Courses({ searchParams }: { searchParams: PageProps<"/academics/courses">["searchParams"] }) {
  const access = await requirePermission("academics.view");
  const manage = canManageCalendar(access);
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const all = await listCourses();
  const needle = q.toLowerCase();
  const rows = needle ? all.filter((c) => c.code.toLowerCase().includes(needle) || c.name.toLowerCase().includes(needle)) : all;
  const offered = all.filter((c) => c.isActive).length;

  return (
    <div className="space-y-6">
      {manage ? (
        <section aria-labelledby="new-course" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="new-course" className="font-semibold text-slate-900">Add a course</h2>
          <p className="mb-4 mt-1 text-sm text-slate-600">Add every course taught in the institution. Branches then choose which courses each class takes.</p>
          <ActionForm action={createCourseAction} submitLabel="Add course" labels={LABELS} resetOnSuccess inline>
            <Field id="course-new-code" label="Code" name="code" required maxLength={40} placeholder="e.g. MATH" className="w-32 uppercase" autoCapitalize="characters" />
            <Field id="course-new-name" label="Course name" name="name" required maxLength={160} placeholder="e.g. Mathematics" className="min-w-52 flex-1" />
            <Field id="course-new-description" label="Description" name="description" maxLength={500} placeholder="Optional" className="min-w-52 flex-1" />
          </ActionForm>
        </section>
      ) : (
        <p className="flex items-start gap-2 rounded-xl bg-white px-4 py-3 text-sm text-slate-700 ring-1 ring-slate-200">
          <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
          Courses are defined by Main Center and shared by every branch. Choose a class&apos;s courses on the class page.
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 p-4">
          <form className="flex items-end gap-2">
            <div>
              <label htmlFor="course-q" className="mb-1.5 block text-xs font-medium text-slate-600">Search</label>
              <input id="course-q" name="q" defaultValue={q} placeholder="Code or name" className={`${inputClass} w-56`} />
            </div>
            <button type="submit" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Search</button>
          </form>
          <p className="text-sm text-slate-600">
            {all.length} course{all.length === 1 ? "" : "s"} · {offered} offered
          </p>
        </div>
        {rows.length === 0 ? (
          <div className="px-5 py-14 text-center text-sm text-slate-600">
            <BookMarked aria-hidden className="mx-auto mb-2 h-6 w-6 text-slate-400" />
            {q ? "No courses match your search." : "No courses yet."}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((c) => (
              <li key={c.id} className="px-5 py-3.5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    <span className="rounded-md bg-violet-50 px-1.5 py-0.5 font-mono text-xs text-violet-800 ring-1 ring-violet-200">{c.code}</span>{" "}
                    <span className="font-medium text-slate-900">{c.name}</span>
                    {!c.isActive && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Not offered</span>}
                    {c.description && <span className="mt-0.5 block text-xs text-slate-500">{c.description}</span>}
                  </span>
                  <span className="text-slate-500">
                    taught in {c.classes} class{c.classes === 1 ? "" : "es"}
                  </span>
                </div>
                {manage && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs font-medium text-sky-800">Edit course</summary>
                    <div className="mt-2 space-y-3">
                      <ActionForm action={updateCourseAction.bind(null, c.id)} submitLabel="Save course" labels={LABELS} buttonClass={smallButton} inline>
                        <Field id={`course-${c.id}-name`} label="Course name" name="name" required maxLength={160} defaultValue={c.name} className="min-w-52 flex-1" />
                        <Field id={`course-${c.id}-description`} label="Description" name="description" maxLength={500} defaultValue={c.description ?? ""} className="min-w-52 flex-1" />
                        <label className="flex items-center gap-2 pb-2.5 text-sm text-slate-700">
                          <input type="checkbox" name="isActive" defaultChecked={c.isActive} className="h-4 w-4 rounded border-slate-300 text-sky-700" />
                          Offered
                        </label>
                      </ActionForm>
                      {c.classes === 0 && (
                        <ActionForm action={deleteCourseAction.bind(null, c.id)} submitLabel="Remove course" buttonClass={smallButton} className="">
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
