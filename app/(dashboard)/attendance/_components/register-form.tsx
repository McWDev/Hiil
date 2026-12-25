"use client";

import { startTransition, useActionState, useMemo, useRef, useState } from "react";
import { CheckCheck, LoaderCircle, Lock, Pencil, Save, Send } from "lucide-react";
import { ATTENDANCE_LABEL, ATTENDANCE_SHORT, ATTENDANCE_STATUSES, countStatuses } from "@/src/modules/attendance/rules";
import type { AttendanceStatus } from "@/src/shared/db/schema";
import { ErrorAlert, SuccessAlert, inputClass, primaryButton, secondaryButton } from "@/src/shared/ui/form";
import type { RegisterState } from "../actions";

export type FormRow = { studentId: string; studentNumber: string; fullName: string; status: AttendanceStatus | null; note: string | null; extra: boolean };

const TONE: Record<AttendanceStatus, string> = {
  PRESENT: "peer-checked:bg-emerald-600 peer-checked:text-white peer-checked:ring-emerald-600",
  ABSENT: "peer-checked:bg-amber-500 peer-checked:text-white peer-checked:ring-amber-500",
  LATE: "peer-checked:bg-sky-600 peer-checked:text-white peer-checked:ring-sky-600",
  EXCUSED: "peer-checked:bg-slate-600 peer-checked:text-white peer-checked:ring-slate-600",
};

/**
 * The class register. Unmarked students start as present, so only exceptions need a
 * click. Without JavaScript it still posts as a normal form.
 */
export function RegisterForm({
  action,
  rows,
  submitted,
  canRecord,
  canCorrect,
}: {
  action: (prev: RegisterState, fd: FormData) => Promise<RegisterState>;
  rows: FormRow[];
  submitted: boolean;
  canRecord: boolean;
  canCorrect: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {} as RegisterState);
  const [correcting, setCorrecting] = useState(false);
  const editable = submitted ? correcting && canCorrect : canRecord;
  const initial = useMemo(() => Object.fromEntries(rows.map((r) => [r.studentId, r.status ?? "PRESENT"])) as Record<string, AttendanceStatus>, [rows]);
  const [marks, setMarks] = useState(initial);
  const counts = countStatuses(Object.values(marks));
  const form = useRef<HTMLFormElement>(null);
  const missing = new Set(state.missing ?? []);

  return (
    <form
      ref={form}
      action={formAction}
      onSubmit={(e) => {
        e.preventDefault(); // keep the marks on screen if the server refuses
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => formAction(fd));
      }}
      className="space-y-4"
    >
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}
      {state.fieldErrors?.marks && <ErrorAlert>{state.fieldErrors.marks[0]}</ErrorAlert>}
      {state.ok && state.message && <SuccessAlert>{state.message}</SuccessAlert>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700" aria-live="polite">
          {ATTENDANCE_STATUSES.map((s) => (
            <span key={s}>
              {ATTENDANCE_LABEL[s]} <span className="font-semibold tabular-nums text-slate-900">{counts[s]}</span>
            </span>
          ))}
        </p>
        {editable && (
          <button
            type="button"
            onClick={() => setMarks(Object.fromEntries(rows.map((r) => [r.studentId, "PRESENT"])) as Record<string, AttendanceStatus>)}
            className={`${secondaryButton} px-3 py-2`}
          >
            <CheckCheck aria-hidden className="h-4 w-4" /> Mark all present
          </button>
        )}
      </div>

      <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
        {rows.map((r) => (
          <li key={r.studentId} className={`flex flex-wrap items-center gap-3 px-4 py-2.5 ${missing.has(r.studentId) ? "bg-amber-50" : ""}`}>
            <span className="min-w-48 flex-1">
              <span className="block text-sm font-medium text-slate-900">{r.fullName}</span>
              <span className="block font-mono text-xs text-slate-500">
                {r.studentNumber}
                {r.extra && <span className="ml-2 font-sans text-slate-500">· no longer in this class that day</span>}
              </span>
            </span>
            <fieldset className="flex gap-1.5" disabled={!editable}>
              <legend className="sr-only">Attendance for {r.fullName}</legend>
              {ATTENDANCE_STATUSES.map((s) => (
                <label key={s} title={ATTENDANCE_LABEL[s]} className="cursor-pointer">
                  <input
                    type="radio"
                    name={`status:${r.studentId}`}
                    value={s}
                    checked={marks[r.studentId] === s}
                    onChange={() => setMarks((m) => ({ ...m, [r.studentId]: s }))}
                    className="peer sr-only"
                  />
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-lg text-sm font-semibold text-slate-600 ring-1 ring-slate-300 transition peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-600 peer-disabled:cursor-default ${TONE[s]}`}
                  >
                    <span aria-hidden>{ATTENDANCE_SHORT[s]}</span>
                    <span className="sr-only">{ATTENDANCE_LABEL[s]}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <input
              name={`note:${r.studentId}`}
              defaultValue={r.note ?? ""}
              maxLength={300}
              disabled={!editable}
              aria-label={`Note for ${r.fullName}`}
              placeholder={editable ? "Note (optional)" : ""}
              className={`${inputClass} w-full py-2 text-sm sm:w-56`}
            />
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-500">P = present, A = absent, L = late, E = excused. Everyone starts as present; mark the exceptions.</p>

      {!submitted && canRecord && (
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
          <button type="submit" name="mode" value="draft" disabled={pending} className={secondaryButton}>
            {pending ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <Save aria-hidden className="h-4 w-4" />} Save draft
          </button>
          <button type="submit" name="mode" value="submit" disabled={pending} className={primaryButton}>
            <Send aria-hidden className="h-4 w-4" /> Submit register
          </button>
        </div>
      )}

      {submitted && (
        <div className="border-t border-slate-100 pt-4">
          {!canCorrect ? (
            <p className="flex items-center gap-2 text-sm text-slate-600">
              <Lock aria-hidden className="h-4 w-4 text-slate-400" /> Submitted. Ask an Academic Manager if a mark needs correcting.
            </p>
          ) : !correcting ? (
            <button type="button" onClick={() => setCorrecting(true)} className={secondaryButton}>
              <Pencil aria-hidden className="h-4 w-4" /> Correct this register
            </button>
          ) : (
            <div className="space-y-3">
              <div>
                <label htmlFor="correct-reason" className="mb-1.5 block text-sm font-medium text-slate-800">Reason for the correction</label>
                <textarea
                  id="correct-reason"
                  name="reason"
                  rows={2}
                  maxLength={500}
                  required
                  aria-invalid={state.fieldErrors?.reason ? true : undefined}
                  className={inputClass}
                  placeholder="e.g. Student arrived late, marked absent by mistake"
                />
                {state.fieldErrors?.reason && <p className="mt-1 text-sm text-amber-800">{state.fieldErrors.reason[0]}</p>}
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMarks(initial);
                    setCorrecting(false);
                  }}
                  className={secondaryButton}
                >
                  Cancel
                </button>
                <button type="submit" name="mode" value="correct" disabled={pending} className={primaryButton}>
                  {pending ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <Save aria-hidden className="h-4 w-4" />} Save correction
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </form>
  );
}
