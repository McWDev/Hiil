import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, CircleCheck, GraduationCap, Info, Pencil } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { can } from "@/src/modules/identity/rbac/policy";
import { getStudentDetail } from "@/src/modules/students/queries";
import {
  BLOOD_TYPE_LABEL,
  EDUCATION_LEVEL_LABEL,
  GENDER_LABEL,
  ORPHAN_STATUS_LABEL,
  STATUS_ACTION,
  STUDENT_STATUS_LABEL,
  ageOn,
  labelOf,
  studentName,
  type Gender,
} from "@/src/modules/students/rules";
import { DecisionForm } from "@/src/shared/ui/decision-form";
import { changeStudentStatusAction, updateStudentAction } from "../actions";
import { StudentForm } from "../_components/student-form";
import { StudentStatusBadge } from "../_components/student-status-badge";
import { StudentClass } from "../_components/student-class";
import { StudentTransfer } from "../_components/student-transfer";
import { StudentAttendance } from "../_components/student-attendance";
import { StudentResults } from "../_components/student-results";
import { StudentFees } from "../_components/student-fees";

export const metadata: Metadata = { title: "Student · HAMS" };

export default function StudentPage({ params, searchParams }: PageProps<"/students/[id]">) {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <Link href="/students" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-sky-800">
        <ArrowLeft aria-hidden className="h-4 w-4" /> All students
      </Link>
      <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-2xl bg-white" />}>
        <StudentView params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const fmt = (d: Date | string | null, withTime = false) =>
  d
    ? new Date(d).toLocaleString(
        "en-GB",
        withTime ? { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" } : { dateStyle: "medium", timeZone: "UTC" },
      ) + (withTime ? " UTC" : "")
    : null;

/** "12 years" on the given ISO day. */
function age(dob: string | null, today: string): string | null {
  const years = ageOn(dob, today);
  return years === null ? null : `${years} year${years === 1 ? "" : "s"}`;
}

const EVENT_LABELS: Record<string, string> = {
  "student.registered": "Registered",
  "student.updated": "Profile updated",
  "student.status_changed": "Status changed",
  "enrollment.created": "Enrolled in a class",
  "enrollment.class_changed": "Moved to another class",
  "enrollment.completed": "Enrollment completed",
  "enrollment.cancelled": "Enrollment cancelled",
  "transfer.requested": "Transfer requested",
  "transfer.rejected": "Transfer rejected",
  "transfer.cancelled": "Transfer request withdrawn",
};

const FIELD_LABELS: Record<string, string> = {
  fullName: "full name",
  placeOfBirth: "place of birth",
  bloodType: "blood type",
  educationLevel: "education level",
  orphanStatus: "orphan status",
  previousSchool: "previous school",
  photo: "photo",
  dateOfBirth: "date of birth",
  gender: "gender",
  phone: "phone",
  email: "email",
  address: "address",
  guardianName: "guardian name",
  guardianRelationship: "guardian relationship",
  guardianPhone: "guardian phone",
  admissionDate: "admission date",
};

async function StudentView({
  params,
  searchParams,
}: {
  params: PageProps<"/students/[id]">["params"];
  searchParams: PageProps<"/students/[id]">["searchParams"];
}) {
  const access = await requirePermission("students.view");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const detail = await getStudentDetail(access, id);
  if (!detail) notFound();
  const { student: s, branch } = detail;
  // Request-time render (after reading the session), so the clock may be read here.
  const today = new Date().toISOString().slice(0, 10);
  const readOnlyBecauseBranch = !detail.canUpdate && can(access, "students.update", branch.id);

  return (
    <>
      {sp.registered === "1" && (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CircleCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          Student registered with number <span className="font-mono font-semibold">{s.studentNumber}</span>.
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            {detail.photoVersion ? (
              // eslint-disable-next-line @next/next/no-img-element -- private, per-user image: not for the image optimiser
              <img
                src={`/students/${s.id}/photo?v=${detail.photoVersion}`}
                alt={`Photo of ${studentName(s)}`}
                className="h-20 w-20 rounded-xl object-cover ring-1 ring-slate-200"
              />
            ) : (
              <span className="flex h-20 w-20 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
                <GraduationCap aria-hidden className="h-8 w-8" />
              </span>
            )}
            <div>
              <h1 className="text-xl font-semibold text-slate-900">{studentName(s)}</h1>
              <p className="text-sm text-slate-500">
                <span className="font-mono">{s.studentNumber}</span> · {branch.name}{" "}
                <span className="font-mono text-xs">{branch.code}</span>
              </p>
            </div>
          </div>
          <StudentStatusBadge status={s.status} />
        </div>

        {readOnlyBecauseBranch && (
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
            <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            The branch is {branch.status.toLowerCase()}, so this record is read-only.
          </p>
        )}

        <div className="mt-5 grid gap-6 border-t border-slate-100 pt-5 sm:grid-cols-2 xl:grid-cols-4">
          <Group title="Student">
            <Item label="Date of birth" value={fmt(s.dateOfBirth)} />
            <Item label="Age" value={age(s.dateOfBirth, today)} />
            <Item label="Place of birth" value={s.placeOfBirth} />
            <Item label="Gender" value={s.gender ? (GENDER_LABEL[s.gender as Gender] ?? s.gender) : null} />
            <Item label="Blood type" value={labelOf(BLOOD_TYPE_LABEL, s.bloodType)} />
            <Item label="Orphan status" value={labelOf(ORPHAN_STATUS_LABEL, s.orphanStatus)} />
            <Item label="Phone" value={s.phone} />
            <Item label="Email" value={s.email} />
            <Item label="Home address" value={s.address} />
          </Group>
          <Group title="Guardian">
            <Item label="Name" value={s.guardianName} />
            <Item label="Relationship" value={s.guardianRelationship} />
            <Item label="Phone" value={s.guardianPhone} />
          </Group>
          <Group title="Education">
            <Item label="Education level" value={labelOf(EDUCATION_LEVEL_LABEL, s.educationLevel)} />
            <Item label="Previous school" value={s.previousSchool} />
          </Group>
          <Group title="Admission">
            <Item label="Branch" value={`${branch.name} (${branch.code})`} />
            <Item label="Admission date" value={fmt(s.admissionDate)} />
            <Item label="Registered" value={`${fmt(s.createdAt, true)}${s.createdByName ? ` by ${s.createdByName}` : ""}`} />
          </Group>
        </div>
      </section>

      <StudentClass access={access} studentId={s.id} studentStatus={s.status} branch={branch} />

      <StudentAttendance access={access} studentId={s.id} branchId={branch.id} />

      <StudentFees access={access} studentId={s.id} branchId={branch.id} />
      <StudentResults access={access} studentId={s.id} branchId={branch.id} />

      <StudentTransfer access={access} studentId={s.id} studentStatus={s.status} branch={branch} />

      {detail.statusChanges.length > 0 && (
        <section aria-labelledby="status-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="status-heading" className="font-semibold text-slate-900">Change status</h2>
          <p className="mt-0.5 mb-4 text-sm text-slate-500">
            Currently {STUDENT_STATUS_LABEL[s.status].toLowerCase()}. Every change is recorded with your name and the reason.
            Transfers to another branch use the transfer workflow.
          </p>
          <DecisionForm
            group="student-status"
            submit={changeStudentStatusAction.bind(null, s.id)}
            actions={detail.statusChanges.map((to) => ({ action: to, ...STATUS_ACTION[to], reasonRequired: true }))}
          />
        </section>
      )}

      {detail.canUpdate && (
        <details className="group rounded-2xl border border-slate-200 bg-white">
          <summary className="flex cursor-pointer items-center gap-2 px-5 py-4 font-semibold text-slate-900 sm:px-6">
            <Pencil aria-hidden className="h-4 w-4 text-sky-600" /> Edit profile
          </summary>
          <div className="border-t border-slate-100 p-5 sm:p-6">
            <StudentForm
              mode="edit"
              hasPhoto={!!detail.photoVersion}
              action={updateStudentAction.bind(null, s.id)}
              values={{
                studentNumber: s.studentNumber,
                fullName: s.fullName,
                dateOfBirth: s.dateOfBirth,
                placeOfBirth: s.placeOfBirth,
                bloodType: s.bloodType,
                educationLevel: s.educationLevel,
                orphanStatus: s.orphanStatus,
                previousSchool: s.previousSchool,
                gender: s.gender,
                phone: s.phone,
                email: s.email,
                address: s.address,
                guardianName: s.guardianName,
                guardianRelationship: s.guardianRelationship,
                guardianPhone: s.guardianPhone,
                admissionDate: s.admissionDate,
              }}
            />
          </div>
        </details>
      )}

      <section aria-labelledby="history-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 id="history-heading" className="font-semibold text-slate-900">History</h2>
        {detail.history.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No events yet.</p>
        ) : (
          <ol className="mt-3 divide-y divide-slate-100">
            {detail.history.map((h) => {
              const m = (h.metadata ?? {}) as { reason?: string; from?: string; to?: string; fields?: string[]; class?: string; term?: string; year?: string };
              const label =
                h.action === "enrollment.created" && m.class
                  ? `Enrolled in ${m.class}${m.term ? ` · ${m.term} ${m.year ?? ""}` : ""}`
                  : h.action === "student.transferred" && m.to
                  ? `Transferred from ${m.from} to ${m.to}${m.class ? ` · placed in ${m.class}` : ""}`
                  : h.action === "transfer.requested" && m.to
                  ? `Transfer to ${m.to} requested`
                  : h.action === "enrollment.class_changed" && m.to
                  ? `Moved from ${m.from} to ${m.to}`
                  : h.action === "student.status_changed" && m.to
                  ? `Status: ${STUDENT_STATUS_LABEL[m.from as keyof typeof STUDENT_STATUS_LABEL] ?? m.from} → ${STUDENT_STATUS_LABEL[m.to as keyof typeof STUDENT_STATUS_LABEL] ?? m.to}`
                  : (EVENT_LABELS[h.action] ?? h.action);
              return (
                <li key={h.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-sm">
                  <span className="text-slate-800">
                    {label}
                    {h.actorName && <span className="text-slate-500"> · by {h.actorName}</span>}
                    {m.fields && m.fields.length > 0 && (
                      <span className="block text-xs text-slate-500">Changed: {m.fields.map((f) => FIELD_LABELS[f] ?? f).join(", ")}</span>
                    )}
                    {m.reason && <span className="block text-xs text-slate-500">Reason: {m.reason}</span>}
                  </span>
                  <time dateTime={h.occurredAt.toISOString()} className="text-xs text-slate-500">{fmt(h.occurredAt, true)}</time>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="mb-3 text-sm font-semibold text-slate-900">{title}</h2>
      <dl className="space-y-3 text-sm">{children}</dl>
    </div>
  );
}

function Item({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-slate-500">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line text-slate-900">{value || "—"}</dd>
    </div>
  );
}
