import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { Info } from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { listGradeScale } from "@/src/modules/exams/exams";
import { canManageGrading, examScope, fmtMarks } from "@/src/modules/exams/rules";
import { ActionForm } from "@/src/shared/ui/action-form";
import { inputClass } from "@/src/shared/ui/form";
import { gradeScaleAction } from "../actions";

export const metadata: Metadata = { title: "Grading scale · HAMS" };

const ROWS = 10;

export default function GradingPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <Grading />
    </Suspense>
  );
}

async function Grading() {
  const access = await requireAccess();
  const scope = examScope(access);
  if (scope !== "all" && scope.length === 0) forbidden();
  const scale = await listGradeScale();
  const manage = canManageGrading(access);
  const rows = Array.from({ length: Math.max(ROWS, scale.length + 2) }, (_, i) => scale[i] ?? null);

  return (
    <div className="space-y-6">
      <p className="flex items-start gap-2 rounded-xl bg-white px-4 py-3 text-sm text-slate-700 ring-1 ring-slate-200">
        <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
        A student&apos;s grade is the highest grade whose lowest percent their average reaches. When an exam is published, the scale in force is saved with it, so later changes don&apos;t alter published grades.
      </p>

      {manage ? (
        <section aria-labelledby="scale-edit" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="scale-edit" className="font-semibold text-slate-900">Grading scale</h2>
          <p className="mb-4 mt-1 text-sm text-slate-600">One grade must start at 0%. Leave a row empty to drop it.</p>
          <ActionForm action={gradeScaleAction} submitLabel="Save grading scale">
            <div className="overflow-x-auto">
              <table className="text-sm">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-medium">Grade</th>
                    <th scope="col" className="px-3 py-2 font-medium">From (%)</th>
                    <th scope="col" className="px-3 py-2 font-medium">Remark</th>
                    <th scope="col" className="px-3 py-2 font-medium">Pass</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((b, i) => (
                    <tr key={i}>
                      <td className="py-1.5 pr-3">
                        <input name={`grade:${i}`} defaultValue={b?.grade ?? ""} maxLength={5} aria-label={`Grade ${i + 1}`} className={`${inputClass} w-20 uppercase`} />
                      </td>
                      <td className="px-3 py-1.5">
                        <input name={`min:${i}`} type="number" min={0} max={100} step="0.01" defaultValue={b ? b.minPercent : ""} aria-label={`Grade ${i + 1} lowest percent`} className={`${inputClass} w-24`} />
                      </td>
                      <td className="px-3 py-1.5">
                        <input name={`remark:${i}`} defaultValue={b?.remark ?? ""} maxLength={60} aria-label={`Grade ${i + 1} remark`} className={`${inputClass} w-48`} />
                      </td>
                      <td className="px-3 py-1.5">
                        <input type="checkbox" name={`pass:${i}`} defaultChecked={b ? b.isPass : true} aria-label={`Grade ${i + 1} is a pass`} className="h-4 w-4 rounded border-slate-300 text-cyan-700" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ActionForm>
        </section>
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="mb-3 font-semibold text-slate-900">Grading scale</h2>
          <table className="text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th scope="col" className="py-2 pr-6 font-medium">Grade</th>
                <th scope="col" className="py-2 pr-6 font-medium">From</th>
                <th scope="col" className="py-2 pr-6 font-medium">Remark</th>
                <th scope="col" className="py-2 font-medium">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {scale.map((b) => (
                <tr key={b.grade}>
                  <td className="py-2 pr-6 font-semibold text-slate-900">{b.grade}</td>
                  <td className="py-2 pr-6 tabular-nums text-slate-700">{fmtMarks(b.minPercent)}%</td>
                  <td className="py-2 pr-6 text-slate-700">{b.remark ?? "—"}</td>
                  <td className="py-2 text-slate-700">{b.isPass ? "Pass" : "Fail"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-slate-500">Main Center sets the grading scale.</p>
        </section>
      )}
    </div>
  );
}
