import Link from "next/link";
import { School } from "lucide-react";
import type { Access } from "@/src/modules/identity/rbac/policy";
import { can } from "@/src/modules/identity/rbac/policy";
import { getStudentEnrollments, listPlacementOptions } from "@/src/modules/academics/enrollments";
import { canManageClasses } from "@/src/modules/academics/rules";
import type { BranchStatus, EnrollmentStatus, StudentStatus } from "@/src/shared/db/schema";
import { ActionForm } from "@/src/shared/ui/action-form";
import { secondaryButton } from "@/src/shared/ui/form";
import { changeClassAction, endEnrollmentAction, enrollStudentAction } from "@/app/(dashboard)/academics/actions";
import { Field, Select, fmtDay } from "@/app/(dashboard)/academics/_components/fields";

const STATUS: Record<EnrollmentStatus, { label: string; cls: string }> = {
  ACTIVE: { label: "Current", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  COMPLETED: { label: "Completed", cls: "bg-slate-100 text-slate-700 ring-slate-200" },
  CANCELLED: { label: "Cancelled", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  TRANSFERRED: { label: "Transferred", cls: "bg-slate-100 text-slate-700 ring-slate-200" },
};
const smallButton = `${secondaryButton} px-3 py-2`;

/** The student's class placement: current class, moves, ending, and the enrollment history. */
export async function StudentClass({
  access,
  studentId,
  studentStatus,
  branch,
}: {
  access: Access;
  studentId: string;
  studentStatus: StudentStatus;
  branch: { id: string; status: BranchStatus };
}) {
  if (!can(access, "academics.view", branch.id)) return null;
  const manage = canManageClasses(access, branch);
  const [rows, options] = await Promise.all([getStudentEnrollments(studentId), manage ? listPlacementOptions(branch.id) : Promise.resolve([])]);
  const current = rows.find((r) => r.status === "ACTIVE");
  const moveTo = current ? options.filter((o) => o.yearId === current.yearId && o.classId !== current.classId) : [];
  const currentOpen = !!current && options.some((o) => o.classId === current.classId); // its year is not closed
  const placements = options.flatMap((o) =>
    o.terms.map((t) => ({
      value: `${o.classId}:${t.id}`,
      label: `${o.className} · ${t.name} ${o.yearName}${o.capacity !== null ? ` (${o.enrolled}/${o.capacity}${o.enrolled >= o.capacity ? ", full" : ""})` : ""}`,
    })),
  );

  return (
    <section aria-labelledby="class-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 id="class-heading" className="font-semibold text-slate-900">Class</h2>

      {current ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sky-50 px-4 py-3 ring-1 ring-sky-100">
          <span className="flex items-center gap-3 text-sm">
            <School aria-hidden className="h-5 w-5 text-sky-700" />
            <span>
              <Link href={`/academics/classes/${current.classId}`} className="font-medium text-sky-900 hover:underline">{current.className}</Link>
              <span className="block text-xs text-slate-600">{current.termName} · {current.yearName} · since {fmtDay(current.startsOn)}</span>
            </span>
          </span>
        </div>
      ) : (
        <p className="mt-1 text-sm text-slate-500">
          {studentStatus === "ACTIVE" ? "Not in a class at the moment." : "Only active students can be placed in a class."}
        </p>
      )}

      {manage && current && currentOpen && (
        <div className="mt-4 space-y-2">
          <details name="enrollment-action" className="rounded-xl ring-1 ring-slate-200">
            <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium text-sky-800">Move to another class</summary>
            <div className="border-t border-slate-100 p-4">
              {moveTo.length === 0 ? (
                <p className="text-sm text-slate-500">There is no other class in {current.yearName} at this branch.</p>
              ) : (
                <ActionForm action={changeClassAction.bind(null, current.id)} submitLabel="Move student" labels={{ classId: "New class", onDate: "Date of the move" }} buttonClass={smallButton} inline>
                  <Select id="move-class" label="New class" name="classId" required placeholder="Choose…"
                    options={moveTo.map((o) => ({ value: o.classId, label: `${o.className}${o.capacity !== null ? ` (${o.enrolled}/${o.capacity}${o.enrolled >= o.capacity ? ", full" : ""})` : ""}` }))} />
                  <Field id="move-date" label="Date of the move" name="onDate" type="date" className="w-48" />
                </ActionForm>
              )}
            </div>
          </details>
          <details name="enrollment-action" className="rounded-xl ring-1 ring-slate-200">
            <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium text-sky-800">Complete enrollment</summary>
            <div className="border-t border-slate-100 p-4">
              <p className="mb-3 text-xs text-slate-500">For a student who finished the class. Empty date: today, or the term&apos;s last day if it has ended.</p>
              <ActionForm action={endEnrollmentAction.bind(null, current.id)} submitLabel="Complete" labels={{ endsOn: "End date", reason: "Note" }} buttonClass={smallButton} inline>
                <input type="hidden" name="kind" value="complete" />
                <Field id="end-date" label="End date" name="endsOn" type="date" className="w-48" />
                <Field id="end-note" label="Note" name="reason" maxLength={500} placeholder="Optional" className="min-w-56 flex-1" />
              </ActionForm>
            </div>
          </details>
          <details name="enrollment-action" className="rounded-xl ring-1 ring-slate-200">
            <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium text-sky-800">Cancel enrollment</summary>
            <div className="border-t border-slate-100 p-4">
              <p className="mb-3 text-xs text-slate-500">For an enrollment made by mistake. The record is kept and marked cancelled.</p>
              <ActionForm action={endEnrollmentAction.bind(null, current.id)} submitLabel="Cancel enrollment" labels={{ reason: "Reason" }} buttonClass={smallButton} inline>
                <input type="hidden" name="kind" value="cancel" />
                <Field id="cancel-reason" label="Reason" name="reason" required maxLength={500} className="min-w-64 flex-1" />
              </ActionForm>
            </div>
          </details>
        </div>
      )}

      {manage && !current && studentStatus === "ACTIVE" && (
        <div className="mt-4">
          {placements.length === 0 ? (
            <p className="text-sm text-slate-500">No class in an open year at this branch yet. Add one on the Classes tab.</p>
          ) : (
            <ActionForm action={enrollStudentAction.bind(null, studentId)} submitLabel="Enroll" labels={{ placement: "Class and term", termId: "Term", startsOn: "Start date", studentId: "Student" }} buttonClass={smallButton} inline>
              <Select id="enroll-placement" label="Class and term" name="placement" required placeholder="Choose…" options={placements} className="min-w-64 flex-1" />
              <Field id="enroll-start-date" label="Start date" name="startsOn" type="date" className="w-48" />
            </ActionForm>
          )}
        </div>
      )}

      {rows.length > 0 && (
        <>
          <h3 className="mt-6 text-sm font-medium text-slate-800">Enrollment history</h3>
          <ol className="mt-2 divide-y divide-slate-100">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-sm">
                <span className="text-slate-800">
                  {r.className} <span className="text-slate-500">· {r.termName} {r.yearName}</span>
                  {r.endReason && <span className="block text-xs text-slate-500">{r.endReason}</span>}
                </span>
                <span className="flex items-center gap-3 text-xs text-slate-500">
                  <span>{fmtDay(r.startsOn)}{r.endsOn ? ` – ${fmtDay(r.endsOn)}` : " – now"}</span>
                  <span className={`rounded-full px-2 py-0.5 font-medium ring-1 ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
