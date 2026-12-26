/**
 * Examination rules shared by the server (enforcement) and the UI. No database access.
 * FUNCTIONAL_REQUIREMENTS §6, WORKFLOWS §5.
 */
import type { ExamPaperStatus, ExamStatus, GradeBand } from "@/src/shared/db/schema";
import { can, canEverywhere, canOperate, scopeFor, type Access, type BranchScope } from "@/src/modules/identity/rbac/policy";

export const EXAM_STATUS_LABEL: Record<ExamStatus, string> = {
  SETUP: "Setting up",
  MARKING: "Marking",
  PUBLISHED: "Published",
};
export const PAPER_STATUS_LABEL: Record<ExamPaperStatus, string> = { DRAFT: "Draft", SUBMITTED: "Submitted" };

type Branch = { id: string; status: string };

/** Create exams, add papers, open marking, return submitted papers. */
export const canManageExams = (access: Access, branch: Branch) => canOperate(access, "exams.manage", branch.id, branch.status);
/** Enter marks on a paper that is open for marking. */
export const canEnterMarks = (access: Access, branch: Branch) => canOperate(access, "exams.marks.enter", branch.id, branch.status);
/** Publish results and reopen published ones. */
export const canPublishResults = (access: Access, branch: Branch) => canOperate(access, "exams.results.publish", branch.id, branch.status);
/** The grading scale is institution-wide: Main Center only. */
export const canManageGrading = (access: Access) => canEverywhere(access, "exams.manage");

const EXAM_PERMISSIONS = ["exams.view", "exams.manage", "exams.marks.enter", "exams.results.publish"] as const;

/** Branches whose exams the viewer may see. */
export function examScope(access: Access): BranchScope {
  const scopes = EXAM_PERMISSIONS.map((p) => scopeFor(access, p));
  if (scopes.includes("all")) return "all";
  return [...new Set(scopes.flatMap((s) => (s === "all" ? [] : [...s])))];
}
export const canViewExams = (access: Access, branchId: string) => EXAM_PERMISSIONS.some((p) => can(access, p, branchId));

/** Marks before publication are visible only to the people who run the exam. */
export const canSeeUnpublished = (access: Access, branchId: string) =>
  can(access, "exams.manage", branchId) || can(access, "exams.marks.enter", branchId) || can(access, "exams.results.publish", branchId);

/* ------------------------------------------------------------------ */
/* Grading                                                            */
/* ------------------------------------------------------------------ */

export const GRADE_PATTERN = /^[A-Z][A-Z0-9+-]{0,4}$/;

/** Checks a whole scale; returns an error message, or null if it is usable. */
export function scaleProblem(bands: readonly GradeBand[]): string | null {
  if (bands.length < 2) return "A scale needs at least two grades.";
  if (bands.length > 20) return "Use at most 20 grades.";
  const grades = new Set<string>();
  const mins = new Set<number>();
  for (const b of bands) {
    if (!GRADE_PATTERN.test(b.grade)) return `"${b.grade}" is not a valid grade. Use up to 5 capitals, digits, + or -.`;
    if (!Number.isFinite(b.minPercent) || b.minPercent < 0 || b.minPercent > 100) return `The lowest percent for ${b.grade} must be between 0 and 100.`;
    if (grades.has(b.grade)) return `Grade ${b.grade} appears twice.`;
    if (mins.has(b.minPercent)) return `Two grades start at ${b.minPercent}%.`;
    grades.add(b.grade);
    mins.add(b.minPercent);
  }
  if (!mins.has(0)) return "One grade must start at 0% so that every result gets a grade.";
  return null;
}

/** Highest first, as the scale is read. */
export const sortScale = (bands: readonly GradeBand[]) => [...bands].sort((a, b) => b.minPercent - a.minPercent);

/** The band for a percentage (0–100), or null when there is no percentage. */
export function gradeFor(percent: number | null, bands: readonly GradeBand[]): GradeBand | null {
  if (percent === null || !Number.isFinite(percent)) return null;
  return sortScale(bands).find((b) => percent >= b.minPercent) ?? null;
}

/* ------------------------------------------------------------------ */
/* Marks                                                              */
/* ------------------------------------------------------------------ */

/** Marks are entered with at most two decimals. */
export function parseMark(raw: string, max: number): { value: number } | { error: string } | null {
  const v = raw.trim().replace(",", ".");
  if (v === "") return null;
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(v)) return { error: "Enter a number with up to two decimals." };
  const n = Number(v);
  if (n > max) return { error: `At most ${fmtMarks(max)}.` };
  return { value: n };
}

export const fmtMarks = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));
export const percentOf = (marks: number, max: number) => (max > 0 ? (marks / max) * 100 : 0);
export const fmtPercent = (p: number | null) => (p === null ? "—" : `${p.toFixed(1).replace(/\.0$/, "")}%`);

/** Ranks by average, highest first; equal averages share a rank (1, 2, 2, 4). */
export function rankBy<T>(rows: readonly T[], score: (r: T) => number | null): Map<T, number> {
  const scored = rows.filter((r) => score(r) !== null).sort((a, b) => score(b)! - score(a)!);
  const out = new Map<T, number>();
  scored.forEach((r, i) => {
    const prev = scored[i - 1];
    out.set(r, prev !== undefined && score(prev) === score(r) ? out.get(prev)! : i + 1);
  });
  return out;
}

/** Weighted term result from published exam averages that carry a weight. */
export function weightedAverage(parts: readonly { percent: number | null; weight: number | null }[]): number | null {
  const usable = parts.filter((p) => p.percent !== null && p.weight);
  const total = usable.reduce((s, p) => s + p.weight!, 0);
  return total === 0 ? null : usable.reduce((s, p) => s + p.percent! * p.weight!, 0) / total;
}
