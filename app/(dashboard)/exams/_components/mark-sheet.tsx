"use client";

import { startTransition, useActionState, useState } from "react";
import { LoaderCircle, Save, Send } from "lucide-react";
import { fmtMarks, fmtPercent, parseMark, percentOf } from "@/src/modules/exams/rules";
import { ErrorAlert, SuccessAlert, inputClass, primaryButton, secondaryButton } from "@/src/shared/ui/form";
import type { MarksState } from "../actions";

export type SheetRow = { studentId: string; studentNumber: string; fullName: string; marks: number | null; absent: boolean; extra: boolean };
type Entry = { value: string; absent: boolean };

/**
 * Mark entry for one paper. Values are checked as you type (number, at most the
 * maximum); the server checks again. Without JavaScript it posts as a normal form.
 */
export function MarkSheet({
  action,
  rows,
  maxMarks,
  editable,
}: {
  action: (prev: MarksState, fd: FormData) => Promise<MarksState>;
  rows: SheetRow[];
  maxMarks: number;
  editable: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {} as MarksState);
  const [entries, setEntries] = useState<Record<string, Entry>>(() =>
    Object.fromEntries(rows.map((r) => [r.studentId, { value: r.marks === null ? "" : fmtMarks(r.marks), absent: r.absent }])),
  );
  const missing = new Set(state.missing ?? []);
  const set = (id: string, patch: Partial<Entry>) => setEntries((e) => ({ ...e, [id]: { ...e[id]!, ...patch } }));

  const parsed = rows.map((r) => {
    const e = entries[r.studentId]!;
    const m = e.absent ? null : parseMark(e.value, maxMarks);
    return { id: r.studentId, absent: e.absent, value: m && "value" in m ? m.value : null, error: m && "error" in m ? m.error : null };
  });
  const done = parsed.filter((p) => p.absent || p.value !== null).length;
  const scored = parsed.filter((p) => p.value !== null || p.absent).map((p) => (p.absent ? 0 : p.value!));
  const average = scored.length ? percentOf(scored.reduce((s, v) => s + v, 0) / scored.length, maxMarks) : null;

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        e.preventDefault(); // keep the typed marks if the server refuses
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => formAction(fd));
      }}
      className="space-y-4"
    >
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}
      {state.ok && state.message && <SuccessAlert>{state.message}</SuccessAlert>}

      <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-700" aria-live="polite">
        <span>Entered <span className="font-semibold tabular-nums text-slate-900">{done}</span> of {rows.length}</span>
        <span>Class average <span className="font-semibold tabular-nums text-slate-900">{fmtPercent(average)}</span></span>
        <span>Out of <span className="font-semibold tabular-nums text-slate-900">{fmtMarks(maxMarks)}</span></span>
      </p>

      <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-medium">Student</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Marks</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Absent</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Percent</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, i) => {
              const e = entries[r.studentId]!;
              const p = parsed[i]!;
              const err = p.error ?? state.rowErrors?.[r.studentId];
              const need = missing.has(r.studentId) && !p.absent && p.value === null;
              const inputId = `mark-${r.studentId}`;
              return (
                <tr key={r.studentId} className={need ? "bg-amber-50" : undefined}>
                  <td className="px-4 py-2">
                    <label htmlFor={inputId} className="font-medium text-slate-900">{r.fullName}</label>
                    <span className="block font-mono text-xs text-slate-500">
                      {r.studentNumber}
                      {r.extra && <span className="ml-2 font-sans text-amber-800">left the class</span>}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <input
                      id={inputId}
                      name={`mark:${r.studentId}`}
                      inputMode="decimal"
                      autoComplete="off"
                      value={e.absent ? "" : e.value}
                      onChange={(ev) => set(r.studentId, { value: ev.target.value })}
                      disabled={!editable || e.absent}
                      aria-invalid={err ? true : undefined}
                      aria-describedby={err ? `${inputId}-err` : undefined}
                      placeholder={e.absent ? "Absent" : `0–${fmtMarks(maxMarks)}`}
                      className={`${inputClass} w-28 tabular-nums ${err ? "ring-amber-500" : ""}`}
                    />
                    {/* A disabled input is not posted: keep the key so the server sees the row. */}
                    {editable && e.absent && <input type="hidden" name={`mark:${r.studentId}`} value="" />}
                    {err && <span id={`${inputId}-err`} className="mt-1 block text-xs text-amber-800">{err}</span>}
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      name={`absent:${r.studentId}`}
                      checked={e.absent}
                      onChange={(ev) => set(r.studentId, { absent: ev.target.checked })}
                      disabled={!editable}
                      aria-label={`${r.fullName} was absent`}
                      className="h-4 w-4 rounded border-slate-300 text-amber-600"
                    />
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-slate-700">
                    {p.absent ? "0% (absent)" : p.value !== null ? fmtPercent(percentOf(p.value, maxMarks)) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editable && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" name="mode" value="draft" disabled={pending} className={secondaryButton}>
            {pending ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <Save aria-hidden className="h-4 w-4" />} Save draft
          </button>
          <button type="submit" name="mode" value="submit" disabled={pending} className={primaryButton}>
            <Send aria-hidden className="h-4 w-4" /> Submit marks
          </button>
          <p className="text-xs text-slate-500">Submit when every student has marks or is marked absent. After that, only the exam officer can return the paper.</p>
        </div>
      )}
    </form>
  );
}
