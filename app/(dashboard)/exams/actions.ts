"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import {
  addPapers,
  createExam,
  deleteExam,
  openMarking,
  publishExam,
  removePaper,
  reopenExam,
  returnPaper,
  setGradeScale,
  updateExam,
  updatePaper,
  type ExamResult,
} from "@/src/modules/exams/exams";
import { saveMarks, type MarkEntry } from "@/src/modules/exams/marks";
import type { GradeBand } from "@/src/shared/db/schema";
import type { ActionState } from "@/src/shared/ui/action-form";
import type { DecisionState } from "@/src/shared/ui/decision-form";

const str = (fd: FormData, key: string, max = 200) => String(fd.get(key) ?? "").slice(0, max);
const examFields = (fd: FormData) => ({ name: str(fd, "name"), weight: str(fd, "weight", 6), startsOn: str(fd, "startsOn", 10), endsOn: str(fd, "endsOn", 10) });

function refresh() {
  revalidatePath("/exams", "layout");
  revalidatePath("/students", "layout");
}
async function run(fn: () => Promise<ExamResult>, message: string): Promise<ActionState> {
  const r = await fn();
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors };
  refresh();
  return { ok: true, message };
}

export async function createExamAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const a = await requireAccess();
  const r = await createExam(a, { ...examFields(fd), branchId: str(fd, "branchId", 40), termId: str(fd, "termId", 40) });
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors };
  refresh();
  redirect(`/exams/${r.examId}`);
}
export async function updateExamAction(id: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(() => updateExam(a, id, examFields(fd)), "Exam saved.");
}
export async function deleteExamAction(id: string): Promise<ActionState> {
  const a = await requireAccess();
  const r = await deleteExam(a, id);
  if (!r.ok) return { error: r.error };
  refresh();
  redirect("/exams?deleted=1");
}

export async function addPapersAction(examId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const a = await requireAccess();
  const r = await addPapers(a, examId, {
    classId: str(fd, "classId", 40),
    courseIds: fd.getAll("courseId").map((v) => String(v).slice(0, 40)),
    maxMarks: str(fd, "maxMarks", 10),
    sitsOn: str(fd, "sitsOn", 10),
  });
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors };
  refresh();
  const skipped = r.skipped ? ` ${r.skipped} already existed.` : "";
  return { ok: true, message: `${r.added} paper${r.added === 1 ? "" : "s"} added.${skipped}` };
}
export async function updatePaperAction(paperId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(() => updatePaper(a, paperId, { maxMarks: str(fd, "maxMarks", 10), sitsOn: str(fd, "sitsOn", 10) }), "Paper saved.");
}
export async function removePaperAction(paperId: string) {
  const a = await requireAccess();
  return run(() => removePaper(a, paperId), "Paper removed.");
}
export async function returnPaperAction(paperId: string, _p: DecisionState, fd: FormData): Promise<DecisionState> {
  const a = await requireAccess();
  const r = await returnPaper(a, paperId, str(fd, "reason", 600));
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors, action: "return" };
  refresh();
  return { ok: true, message: "Paper returned to draft. Marks can be changed again." };
}

/** Open marking, publish, or reopen (reason required). */
export async function examWorkflowAction(examId: string, _p: DecisionState, fd: FormData): Promise<DecisionState> {
  const a = await requireAccess();
  const action = str(fd, "action", 20);
  const reason = str(fd, "reason", 600);
  const r =
    action === "open" ? await openMarking(a, examId) : action === "publish" ? await publishExam(a, examId) : action === "reopen" ? await reopenExam(a, examId, reason) : { ok: false as const, error: "Unknown action." };
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors, action };
  refresh();
  const message = action === "open" ? "Marking is open. Teachers can enter marks now." : action === "publish" ? "Results published." : "Results reopened for corrections.";
  return { ok: true, message, action };
}

export type MarksState = { ok?: boolean; message?: string; error?: string; rowErrors?: Record<string, string>; missing?: string[] };

/** Reads "mark:<studentId>" and "absent:<studentId>" fields from the mark sheet. */
function entriesFrom(fd: FormData): MarkEntry[] {
  const out: MarkEntry[] = [];
  for (const [key, value] of fd.entries()) {
    if (!key.startsWith("mark:") || typeof value !== "string") continue;
    const studentId = key.slice(5, 50);
    out.push({ studentId, value: value.slice(0, 12), absent: fd.get(`absent:${studentId}`) === "on" });
  }
  return out;
}

export async function saveMarksAction(paperId: string, _p: MarksState, fd: FormData): Promise<MarksState> {
  const a = await requireAccess();
  const mode = str(fd, "mode", 10) === "submit" ? "submit" : "draft";
  const r = await saveMarks(a, paperId, entriesFrom(fd), mode);
  if (!r.ok) return { error: r.error, rowErrors: r.rowErrors, missing: r.missing };
  refresh();
  const what = mode === "submit" ? "Marks submitted" : "Draft saved";
  return { ok: true, message: `${what}${r.changed ? ` (${r.changed} mark${r.changed === 1 ? "" : "s"} changed)` : ""}.` };
}

/** Grading scale rows: grade:<i>, min:<i>, remark:<i>, pass:<i>; blank rows are ignored. */
export async function gradeScaleAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const a = await requireAccess();
  const bands: GradeBand[] = [];
  for (let i = 0; i < 20; i++) {
    const grade = str(fd, `grade:${i}`, 10).trim();
    const min = str(fd, `min:${i}`, 10).trim();
    if (!grade && !min) continue;
    bands.push({ grade, minPercent: min === "" ? Number.NaN : Number(min), remark: str(fd, `remark:${i}`, 80), isPass: fd.get(`pass:${i}`) === "on" });
  }
  return run(() => setGradeScale(a, bands), "Grading scale saved.");
}
