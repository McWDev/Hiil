import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Info, Search, Users } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { getClassDetail, listEnrollableStudents } from "@/src/modules/academics/enrollments";
import { YEAR_STATUS_LABEL } from "@/src/modules/academics/rules";
import { ActionForm } from "@/src/shared/ui/action-form";
import { inputClass } from "@/src/shared/ui/form";
import { enrollClassAction } from "../../actions";
import { Field, Select, fmtDay, fmtRange } from "../../_components/fields";

export const metadata: Metadata = { title: "Class · HAMS" };

const ENROLL_LABELS = { studentId: "Students", termId: "Term", startsOn: "Start date" };

export default function ClassPage({ params, searchParams }: PageProps<"/academics/classes/[id]">) {
  return (
    <div className="space-y-6">
      <Link href="/academics/classes" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-sky-800">
        <ArrowLeft aria-hidden className="h-4 w-4" /> All classes
      </Link>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
        <ClassView params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ClassView({
  params,
  searchParams,
}: {
  params: PageProps<"/academics/classes/[id]">["params"];
  searchParams: PageProps<"/academics/classes/[id]">["searchParams"];
}) {
  const access = await requirePermission("academics.view");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const c = await getClassDetail(access, id);
  if (!c) notFound();
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const candidates = c.canManage ? await listEnrollableStudents(c.branch.id, q) : [];
  // Request-time render (after reading the session), so the clock may be read here.
  const today = new Date().toISOString().slice(0, 10);
  const openTerms = c.terms.filter((t) => t.endsOn >= today);
  const currentTerm = c.terms.find((t) => t.startsOn <= today && today <= t.endsOn) ?? openTerms[0];
  const left = c.capacity === null ? null : Math.max(0, c.capacity - c.roster.length);
  const pct = c.capacity ? Math.min(100, Math.round((c.roster.length / c.capacity) * 100)) : 0;

  return (
    <>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
              <Users aria-hidden className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-xl font-semibold text-slate-900">{c.name}</h1>
              <p className="text-sm text-slate-500">
                {c.branch.name} <span className="font-mono text-xs">{c.branch.code}</span> · {c.year.name} ({YEAR_STATUS_LABEL[c.year.status]})
                {c.program && ` · ${c.program.name}`}
              </p>
            </div>
          </div>
          <div className="min-w-44 text-right">
            <p className="text-2xl font-semibold text-slate-900 tabular-nums">
              {c.roster.length}
              {c.capacity !== null && <span className="text-base font-normal text-slate-500"> / {c.capacity}</span>}
            </p>
            <p className="text-xs text-slate-500">
              {c.capacity === null ? "enrolled · no capacity limit" : left === 0 ? "enrolled · class is full" : `enrolled · ${left} place${left === 1 ? "" : "s"} left`}
            </p>
            {c.capacity !== null && (
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${pct}% of places taken`}>
                <div className={`h-full rounded-full ${left === 0 ? "bg-amber-500" : "bg-sky-500"}`} style={{ width: `${pct}%` }} />
              </div>
            )}
          </div>
        </div>
        {c.year.status === "CLOSED" && (
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
            <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            {c.year.name} is closed, so this class is read-only.
          </p>
        )}
      </section>

      <section aria-labelledby="roster-heading" className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 px-5 py-4 sm:px-6">
          <h2 id="roster-heading" className="font-semibold text-slate-900">Students in this class</h2>
          {c.pastCount > 0 && <p className="text-xs text-slate-500">{c.pastCount} earlier enrollment{c.pastCount === 1 ? "" : "s"} kept in student histories</p>}
        </div>
        {c.roster.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-600">No students enrolled yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-medium sm:px-6">Student</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Number</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Term</th>
                  <th scope="col" className="px-5 py-2.5 font-medium sm:px-6">Since</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {c.roster.map((r) => (
                  <tr key={r.enrollmentId}>
                    <td className="px-5 py-2.5 sm:px-6">
                      <Link href={`/students/${r.studentId}`} className="font-medium text-sky-800 hover:underline">
                        {r.firstName} {r.lastName}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-600">{r.studentNumber}</td>
                    <td className="px-3 py-2.5 text-slate-700">{r.termName}</td>
                    <td className="px-5 py-2.5 text-slate-700 sm:px-6">{fmtDay(r.startsOn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {c.roster.length > 0 && c.canManage && (
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500 sm:px-6">To move a student to another class or end an enrollment, open the student.</p>
        )}
      </section>

      {c.canManage && (
        <section aria-labelledby="enroll-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="enroll-heading" className="font-semibold text-slate-900">Enroll students</h2>
          <p className="mt-0.5 mb-4 text-sm text-slate-500">Active students of {c.branch.name} who are not in a class yet.</p>

          {c.terms.length === 0 ? (
            <p className="flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
              <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
              {c.year.name} has no terms yet. Main Center adds terms on the Calendar tab.
            </p>
          ) : (
            <>
              <form className="mb-4 flex flex-wrap items-end gap-2" role="search">
                <div className="min-w-56 flex-1">
                  <label htmlFor="enroll-q" className="mb-1.5 block text-xs font-medium text-slate-600">Find a student</label>
                  <input id="enroll-q" name="q" type="search" defaultValue={q} placeholder="Name or student number" className={inputClass} />
                </div>
                <button type="submit" className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
                  <Search aria-hidden className="h-4 w-4" /> Search
                </button>
              </form>

              {candidates.length === 0 ? (
                <p className="rounded-xl bg-slate-50 px-3.5 py-6 text-center text-sm text-slate-600">
                  {q ? "No matching students without a class." : "Every active student of this branch is already in a class."}
                </p>
              ) : (
                <ActionForm key={q} action={enrollClassAction.bind(null, c.id)} submitLabel="Enroll selected" labels={ENROLL_LABELS} resetOnSuccess>
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium text-slate-800">
                      Students{candidates.length >= 100 && <span className="font-normal text-slate-500"> · first 100 shown, search to narrow</span>}
                    </legend>
                    <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-xl ring-1 ring-slate-200">
                      {candidates.map((s) => (
                        <li key={s.id}>
                          <label className="flex cursor-pointer items-center gap-3 px-3.5 py-2.5 text-sm hover:bg-sky-50">
                            <input type="checkbox" name="studentId" value={s.id} className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500" />
                            <span className="text-slate-900">{s.firstName} {s.lastName}</span>
                            <span className="ml-auto font-mono text-xs text-slate-500">{s.studentNumber}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </fieldset>
                  <div className="flex flex-wrap gap-4">
                    <Select id="enroll-term" label="Term" name="termId" required defaultValue={currentTerm?.id}
                      options={c.terms.map((t) => ({ value: t.id, label: `${t.name} · ${fmtRange(t.startsOn, t.endsOn)}${t.endsOn < today ? " (ended)" : ""}` }))} />
                    <Field id="enroll-start" label="Start date" name="startsOn" type="date" className="w-48" />
                  </div>
                  <p className="text-xs text-slate-500">Leave the start date empty to start today (or on the first day of a term that has not begun).</p>
                </ActionForm>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}
