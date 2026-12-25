import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Info } from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { attendanceToday, getRegister } from "@/src/modules/attendance/registers";
import { addDays, isIsoDay } from "@/src/modules/attendance/rules";
import { inputClass } from "@/src/shared/ui/form";
import { saveRegisterAction } from "../../actions";
import { RegisterForm } from "../../_components/register-form";

export const metadata: Metadata = { title: "Class register · HAMS" };

const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const fmtTime = (d: Date) => d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";

export default function RegisterPage({ params, searchParams }: PageProps<"/attendance/classes/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <RegisterView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function RegisterView({
  params,
  searchParams,
}: {
  params: PageProps<"/attendance/classes/[id]">["params"];
  searchParams: PageProps<"/attendance/classes/[id]">["searchParams"];
}) {
  const access = await requireAccess();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const day = typeof sp.date === "string" && isIsoDay(sp.date) ? sp.date : attendanceToday();
  const r = await getRegister(access, id, day);
  if (!r) notFound();
  const submitted = r.session?.status === "SUBMITTED";
  const href = (d: string) => `/attendance/classes/${r.classId}?date=${d}`;

  return (
    <div className="space-y-6">
      <Link href={`/attendance?date=${day}`} className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-sky-800">
        <ArrowLeft aria-hidden className="h-4 w-4" /> All classes on this day
      </Link>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{r.className}</h2>
            <p className="text-sm text-slate-500">
              {r.branch.name} <span className="font-mono text-xs">{r.branch.code}</span> · {r.year.name}
              {r.term && ` · ${r.term.name}`}
            </p>
          </div>
          <div className="flex items-end gap-2">
            <Link href={href(addDays(day, -1))} aria-label="Previous day" className="rounded-xl border border-slate-300 bg-white p-2.5 text-slate-600 hover:bg-slate-50">
              <ChevronLeft aria-hidden className="h-4 w-4" />
            </Link>
            <form className="flex items-end gap-2">
              <div>
                <label htmlFor="reg-date" className="mb-1 block text-xs font-medium text-slate-600">Day</label>
                <input id="reg-date" type="date" name="date" defaultValue={day} max={r.today} className={`${inputClass} w-auto py-2`} />
              </div>
              <button type="submit" className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Go</button>
            </form>
            {day < r.today ? (
              <Link href={href(addDays(day, 1))} aria-label="Next day" className="rounded-xl border border-slate-300 bg-white p-2.5 text-slate-600 hover:bg-slate-50">
                <ChevronRight aria-hidden className="h-4 w-4" />
              </Link>
            ) : (
              <span aria-hidden className="rounded-xl border border-slate-200 p-2.5 text-slate-300"><ChevronRight className="h-4 w-4" /></span>
            )}
          </div>
        </div>

        <p className="mt-4 text-sm text-slate-700">
          <span className="font-medium text-slate-900">{fmtDay(day)}</span>
          {day === r.today && <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800 ring-1 ring-sky-200">Today</span>}
          <span className="ml-2 text-slate-500">
            {!r.session
              ? "· Not taken yet"
              : submitted
                ? `· Submitted${r.session.submittedByName ? ` by ${r.session.submittedByName}` : ""}${r.session.submittedAt ? `, ${fmtTime(r.session.submittedAt)}` : ""}`
                : `· Draft, last saved ${fmtTime(r.session.updatedAt)}`}
          </span>
        </p>
      </section>

      <section aria-label="Register" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        {r.problem && !r.session ? (
          <p className="flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
            <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" /> {r.problem}
          </p>
        ) : r.rows.length === 0 ? (
          <p className="flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
            <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            No students were in this class on this day. Enroll students on the class page in Academics.
          </p>
        ) : (
          <>
            {r.problem && <p className="mb-4 text-sm text-slate-600">{r.problem}</p>}
            {!r.canRecord && !submitted && (
              <p className="mb-4 flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
                <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                {r.branch.status !== "ACTIVE" ? "The branch is not active, so attendance is read-only." : "You can view this register but not take attendance."}
              </p>
            )}
            <RegisterForm
              key={`${r.session?.id ?? "new"}-${r.session?.status ?? ""}-${r.session?.updatedAt.getTime() ?? 0}`}
              action={saveRegisterAction.bind(null, r.classId, day)}
              rows={r.rows}
              submitted={submitted}
              canRecord={r.canRecord && !r.problem}
              canCorrect={r.canCorrect && !r.problem}
            />
          </>
        )}
      </section>
    </div>
  );
}
