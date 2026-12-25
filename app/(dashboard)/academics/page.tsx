import type { Metadata } from "next";
import { Suspense } from "react";
import { CalendarDays, Info, Pencil } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { listAcademicYears, type YearRow } from "@/src/modules/academics/queries";
import { YEAR_ACTIONS, YEAR_STATUS_LABEL, canManageCalendar } from "@/src/modules/academics/rules";
import type { AcademicYearStatus } from "@/src/shared/db/schema";
import { ActionForm } from "@/src/shared/ui/action-form";
import { secondaryButton } from "@/src/shared/ui/form";
import {
  createTermAction,
  createYearAction,
  deleteTermAction,
  updateTermAction,
  updateYearAction,
  yearStatusAction,
} from "./actions";
import { Field, fmtRange } from "./_components/fields";

export const metadata: Metadata = { title: "Academic calendar · HAMS" };

const RANGE_LABELS = { name: "Name", startsOn: "Start", endsOn: "End" };
const smallButton = `${secondaryButton} px-3 py-2`;

export default function CalendarPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <Calendar />
    </Suspense>
  );
}

const STATUS_STYLE: Record<AcademicYearStatus, string> = {
  PLANNED: "bg-sky-50 text-sky-800 ring-sky-200",
  ACTIVE: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  CLOSED: "bg-slate-100 text-slate-600 ring-slate-200",
};

async function Calendar() {
  const access = await requirePermission("academics.view");
  const manage = canManageCalendar(access);
  const years = await listAcademicYears();

  return (
    <div className="space-y-6">
      {!manage && (
        <p className="flex items-start gap-2 rounded-xl bg-white px-4 py-3 text-sm text-slate-700 ring-1 ring-slate-200">
          <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
          The academic calendar is set by Main Center for every branch.
        </p>
      )}

      {manage && (
        <section aria-labelledby="new-year" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="new-year" className="mb-4 font-semibold text-slate-900">Add an academic year</h2>
          <ActionForm action={createYearAction} submitLabel="Add year" labels={RANGE_LABELS} resetOnSuccess inline>
            <Field id="year-new-name" label="Name" name="name" required maxLength={80} placeholder="e.g. 2026/2027" className="min-w-48 flex-1" />
            <Field id="year-new-start" label="Start" name="startsOn" type="date" required />
            <Field id="year-new-end" label="End" name="endsOn" type="date" required />
          </ActionForm>
        </section>
      )}

      {years.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-14 text-center text-sm text-slate-600">
          <CalendarDays aria-hidden className="mx-auto mb-2 h-6 w-6 text-slate-400" />
          No academic years yet.
        </div>
      ) : (
        years.map((y) => <YearCard key={y.id} year={y} manage={manage} />)
      )}
    </div>
  );
}

function YearCard({ year: y, manage }: { year: YearRow; manage: boolean }) {
  const open = y.status !== "CLOSED";
  const editable = manage && open;
  const action = y.status === "PLANNED" ? "activate" : y.status === "ACTIVE" ? "close" : null;

  return (
    <section aria-labelledby={`year-${y.id}`} className="rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 sm:p-6">
        <div>
          <h2 id={`year-${y.id}`} className="flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-900">
            {y.name}
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLE[y.status]}`}>{YEAR_STATUS_LABEL[y.status]}</span>
          </h2>
          <p className="text-sm text-slate-600">
            {fmtRange(y.startsOn, y.endsOn)} · {y.terms.length} term{y.terms.length === 1 ? "" : "s"} · {y.classes} class{y.classes === 1 ? "" : "es"}
          </p>
        </div>
        {manage && action && (
          <ActionForm action={yearStatusAction.bind(null, y.id)} submitLabel={YEAR_ACTIONS[action].label} buttonClass={smallButton} className="">
            <input type="hidden" name="action" value={action} />
            <p className="max-w-xs text-xs text-slate-500">{YEAR_ACTIONS[action].explain}</p>
          </ActionForm>
        )}
      </div>

      {editable && (
        <details className="border-t border-slate-100">
          <summary className="flex cursor-pointer items-center gap-2 px-5 py-3 text-sm font-medium text-sky-800 sm:px-6">
            <Pencil aria-hidden className="h-3.5 w-3.5" /> Edit year
          </summary>
          <div className="px-5 pb-5 sm:px-6">
            <ActionForm action={updateYearAction.bind(null, y.id)} submitLabel="Save year" labels={RANGE_LABELS} inline>
              <Field id={`year-${y.id}-name`} label="Name" name="name" required maxLength={80} defaultValue={y.name} className="min-w-48 flex-1" />
              <Field id={`year-${y.id}-start`} label="Start" name="startsOn" type="date" required defaultValue={y.startsOn} />
              <Field id={`year-${y.id}-end`} label="End" name="endsOn" type="date" required defaultValue={y.endsOn} />
            </ActionForm>
          </div>
        </details>
      )}

      <div className="border-t border-slate-100 px-5 py-4 sm:px-6">
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Terms</h3>
        {y.terms.length === 0 ? (
          <p className="text-sm text-slate-500">No terms yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {y.terms.map((t) => (
              <li key={t.id} className="py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-medium text-slate-900">{t.name}</span>
                  <span className="text-slate-600">
                    {fmtRange(t.startsOn, t.endsOn)}
                    {t.enrollments > 0 && <span className="text-slate-500"> · {t.enrollments} enrollments</span>}
                  </span>
                </div>
                {editable && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs font-medium text-sky-800">Edit term</summary>
                    <div className="mt-2 space-y-3">
                      <ActionForm action={updateTermAction.bind(null, t.id)} submitLabel="Save term" labels={RANGE_LABELS} inline>
                        <Field id={`term-${t.id}-name`} label="Name" name="name" required maxLength={80} defaultValue={t.name} className="min-w-40 flex-1" />
                        <Field id={`term-${t.id}-start`} label="Start" name="startsOn" type="date" required defaultValue={t.startsOn} />
                        <Field id={`term-${t.id}-end`} label="End" name="endsOn" type="date" required defaultValue={t.endsOn} />
                      </ActionForm>
                      {t.enrollments === 0 && (
                        <ActionForm action={deleteTermAction.bind(null, t.id)} submitLabel="Remove term" buttonClass={smallButton} className="">
                          <span className="sr-only">Remove {t.name}</span>
                        </ActionForm>
                      )}
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
        {editable && (
          <div className="mt-3 rounded-xl bg-slate-50 p-4">
            <h4 className="mb-3 text-sm font-medium text-slate-800">Add a term</h4>
            <ActionForm action={createTermAction.bind(null, y.id)} submitLabel="Add term" labels={RANGE_LABELS} resetOnSuccess inline>
              <Field id={`term-new-${y.id}-name`} label="Name" name="name" required maxLength={80} placeholder="e.g. Term 1" className="min-w-40 flex-1" />
              <Field id={`term-new-${y.id}-start`} label="Start" name="startsOn" type="date" required min={y.startsOn} max={y.endsOn} />
              <Field id={`term-new-${y.id}-end`} label="End" name="endsOn" type="date" required min={y.startsOn} max={y.endsOn} />
            </ActionForm>
          </div>
        )}
      </div>
    </section>
  );
}
