import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRightLeft, ChevronLeft, ChevronRight, GraduationCap, Search, UserPlus } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { scopeFor } from "@/src/modules/identity/rbac/policy";
import {
  PAGE_SIZE,
  countStudentsByStatus,
  listRegistrationBranches,
  listStudentBranches,
  listStudents,
} from "@/src/modules/students/queries";
import { STUDENT_STATUS_LABEL, studentName } from "@/src/modules/students/rules";
import { studentStatuses, type StudentStatus } from "@/src/shared/db/schema";
import { inputClass, primaryButton, secondaryButton } from "@/src/shared/ui/form";
import { StudentStatusBadge } from "./_components/student-status-badge";

export const metadata: Metadata = { title: "Students · HAMS" };

type SP = PageProps<"/students">["searchParams"];

export default function StudentsPage({ searchParams }: PageProps<"/students">) {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
            <GraduationCap aria-hidden className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Students</h1>
            <p className="text-sm text-slate-600">Admissions, profiles and student status.</p>
          </div>
        </div>
        <Suspense fallback={null}>
          <RegisterButton />
        </Suspense>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
        <StudentList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function RegisterButton() {
  const access = await requirePermission("students.view");
  const register = (await listRegistrationBranches(access)).length > 0;
  const transfers = scopeFor(access, "transfers.view");
  return (
    <div className="flex flex-wrap gap-2">
      {(transfers === "all" || transfers.length > 0) && (
        <Link href="/students/transfers" className={secondaryButton}>
          <ArrowRightLeft aria-hidden className="h-4 w-4" /> Transfers
        </Link>
      )}
      {register && (
        <Link href="/students/new" className={primaryButton}>
          <UserPlus aria-hidden className="h-4 w-4" /> Register student
        </Link>
      )}
    </div>
  );
}

const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

async function StudentList({ searchParams }: { searchParams: SP }) {
  const access = await requirePermission("students.view");
  const sp = await searchParams;
  const q = one(sp.q).slice(0, 100);
  const status = (studentStatuses as readonly string[]).includes(one(sp.status)) ? (one(sp.status) as StudentStatus) : undefined;
  const page = Math.max(1, Number.parseInt(one(sp.page), 10) || 1);
  const institution = scopeFor(access, "students.view") === "all";
  const branchOptions = await listStudentBranches(access);
  // Only branches the viewer may see are accepted as a filter.
  const branchId = branchOptions.some((b) => b.id === one(sp.branch)) ? one(sp.branch) : undefined;
  const [list, counts] = await Promise.all([
    listStudents(access, { q, status, branchId, page }),
    countStudentsByStatus(access, branchId),
  ]);
  const total = Object.values(counts).reduce((s, n) => s + (n ?? 0), 0);
  const pages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));
  const showBranch = institution || branchOptions.length > 1;
  const href = (over: { status?: StudentStatus | null; page?: number }) => {
    const p = new URLSearchParams();
    const s = over.status === null ? undefined : (over.status ?? status);
    if (s) p.set("status", s);
    if (q) p.set("q", q);
    if (branchId) p.set("branch", branchId);
    if (over.page && over.page > 1) p.set("page", String(over.page));
    const str = p.toString();
    return str ? `/students?${str}` : "/students";
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white">
      <nav aria-label="Filter by status" className="flex gap-1 overflow-x-auto border-b border-slate-100 px-3 pt-3">
        {[undefined, ...studentStatuses].map((s) => {
          const on = s === status;
          const n = s ? (counts[s] ?? 0) : total;
          if (s && n === 0 && !on) return null;
          return (
            <Link
              key={s ?? "all"}
              href={href({ status: s ?? null, page: 1 })}
              aria-current={on ? "page" : undefined}
              className={`-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap ${on ? "border-sky-600 font-medium text-sky-900" : "border-transparent text-slate-600 hover:text-slate-900"}`}
            >
              {s ? STUDENT_STATUS_LABEL[s] : "All"} <span className="text-slate-400">{n}</span>
            </Link>
          );
        })}
      </nav>

      <form role="search" className="flex flex-wrap gap-3 border-b border-slate-100 p-4">
        {status && <input type="hidden" name="status" value={status} />}
        <label htmlFor="q" className="sr-only">Search students</label>
        <div className="relative min-w-60 flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input id="q" name="q" type="search" defaultValue={q} placeholder="Name, student number, guardian or phone" className={`${inputClass} pl-9`} />
        </div>
        {showBranch && (
          <>
            <label htmlFor="branch" className="sr-only">Branch</label>
            <select id="branch" name="branch" defaultValue={branchId ?? ""} className={`${inputClass} w-auto`}>
              <option value="">{institution ? "All branches" : "All my branches"}</option>
              {branchOptions.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
              ))}
            </select>
          </>
        )}
        <button type="submit" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Search</button>
      </form>

      {list.rows.length === 0 ? (
        <div className="px-5 py-14 text-center">
          <p className="text-sm text-slate-600">
            {total === 0 && !q ? "No students registered yet." : "No students match your search."}
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs tracking-wide text-slate-500 uppercase">
                  <th scope="col" className="px-5 py-3 font-medium">Student</th>
                  <th scope="col" className="px-5 py-3 font-medium">Status</th>
                  {showBranch && <th scope="col" className="px-5 py-3 font-medium">Branch</th>}
                  <th scope="col" className="px-5 py-3 font-medium">Guardian</th>
                  <th scope="col" className="px-5 py-3 font-medium">Registered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.rows.map((s) => (
                  <tr key={s.id} className="hover:bg-sky-50/40">
                    <td className="px-5 py-3">
                      <Link href={`/students/${s.id}`} className="font-medium text-slate-900 hover:text-sky-800">{studentName(s)}</Link>
                      <span className="block font-mono text-xs text-slate-500">{s.studentNumber}</span>
                    </td>
                    <td className="px-5 py-3"><StudentStatusBadge status={s.status} /></td>
                    {showBranch && (
                      <td className="px-5 py-3 text-slate-700">
                        {s.branchName} <span className="font-mono text-xs text-slate-500">{s.branchCode}</span>
                      </td>
                    )}
                    <td className="px-5 py-3 text-slate-700">
                      {s.guardianName ?? "—"}
                      {s.guardianPhone && <span className="block text-xs text-slate-500">{s.guardianPhone}</span>}
                    </td>
                    <td className="px-5 py-3 text-slate-600">{fmtDate(s.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-sm text-slate-600">
            <span>
              {(list.page - 1) * PAGE_SIZE + 1}–{(list.page - 1) * PAGE_SIZE + list.rows.length} of {list.total}
            </span>
            {pages > 1 && (
              <span className="flex items-center gap-1">
                {list.page > 1 && (
                  <Link href={href({ page: list.page - 1 })} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-slate-100">
                    <ChevronLeft aria-hidden className="h-4 w-4" /> Previous
                  </Link>
                )}
                <span className="px-2">Page {list.page} of {pages}</span>
                {list.page < pages && (
                  <Link href={href({ page: list.page + 1 })} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-slate-100">
                    Next <ChevronRight aria-hidden className="h-4 w-4" />
                  </Link>
                )}
              </span>
            )}
          </div>
        </>
      )}
    </section>
  );
}
