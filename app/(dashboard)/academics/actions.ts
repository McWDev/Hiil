"use server";

import { revalidatePath } from "next/cache";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import {
  changeYearStatus,
  createAcademicYear,
  createClassSection,
  createCourse,
  createTerm,
  deleteClassSection,
  deleteCourse,
  setClassCourses,
  deleteTerm,
  updateAcademicYear,
  updateClassSection,
  updateCourse,
  updateTerm,
  type AcademicResult,
} from "@/src/modules/academics/commands";
import {
  changeClass,
  endEnrollment,
  enrollStudents,
  type EndKind,
  type EnrollResult,
  type EnrollSkip,
} from "@/src/modules/academics/enrollments";
import type { YearAction } from "@/src/modules/academics/rules";
import type { ActionState } from "@/src/shared/ui/action-form";

const str = (fd: FormData, key: string, max = 200) => String(fd.get(key) ?? "").slice(0, max);
const range = (fd: FormData) => ({ name: str(fd, "name"), startsOn: str(fd, "startsOn", 10), endsOn: str(fd, "endsOn", 10) });
const cls = (fd: FormData) => ({ name: str(fd, "name"), capacity: str(fd, "capacity", 6) });

/** Runs a use case and turns its result into form state, refreshing the academic pages on success. */
async function run(fn: () => Promise<AcademicResult>, message: string): Promise<ActionState> {
  const r = await fn();
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors };
  revalidatePath("/academics", "layout");
  return { ok: true, message };
}

export async function createYearAction(_p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(() => createAcademicYear(a, range(fd)), "Academic year added.");
}
export async function updateYearAction(id: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(() => updateAcademicYear(a, id, range(fd)), "Academic year saved.");
}
export async function yearStatusAction(id: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  const action = str(fd, "action", 20) as YearAction;
  return run(() => changeYearStatus(a, id, action), action === "activate" ? "This is now the current year." : "Year closed.");
}
export async function createTermAction(yearId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(() => createTerm(a, yearId, range(fd)), "Term added.");
}
export async function updateTermAction(termId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(() => updateTerm(a, termId, range(fd)), "Term saved.");
}
export async function deleteTermAction(termId: string) {
  const a = await requireAccess();
  return run(() => deleteTerm(a, termId), "Term removed.");
}
export async function createCourseAction(_p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(() => createCourse(a, { code: str(fd, "code", 40), name: str(fd, "name"), description: str(fd, "description", 600) }), "Course added.");
}
export async function updateCourseAction(id: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(
    () => updateCourse(a, id, { name: str(fd, "name"), description: str(fd, "description", 600), isActive: fd.get("isActive") === "on" }),
    "Course saved.",
  );
}
export async function deleteCourseAction(id: string) {
  const a = await requireAccess();
  return run(() => deleteCourse(a, id), "Course removed.");
}
export async function setClassCoursesAction(classId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  const ids = fd.getAll("courseId").map((v) => String(v).slice(0, 40));
  return run(() => setClassCourses(a, classId, ids), "Class courses saved.");
}
export async function createClassAction(_p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(
    () => createClassSection(a, { ...cls(fd), branchId: str(fd, "branchId", 40), academicYearId: str(fd, "academicYearId", 40) }),
    "Class added.",
  );
}
export async function updateClassAction(id: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(() => updateClassSection(a, id, cls(fd)), "Class saved.");
}
export async function deleteClassAction(id: string) {
  const a = await requireAccess();
  return run(() => deleteClassSection(a, id), "Class removed.");
}

/* Enrollments ------------------------------------------------------- */

function enrolled(r: EnrollResult<{ enrolled: number; skipped: EnrollSkip[] }>): ActionState {
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors };
  revalidatePath("/academics", "layout");
  revalidatePath("/students", "layout");
  const skipped = r.skipped.length ? ` Not enrolled: ${r.skipped.map((s) => `${s.name} (${s.reason})`).join(", ")}.` : "";
  return { ok: true, message: `${r.enrolled} student${r.enrolled === 1 ? "" : "s"} enrolled.${skipped}` };
}
function done(r: EnrollResult, message: string): ActionState {
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors };
  revalidatePath("/academics", "layout");
  revalidatePath("/students", "layout");
  return { ok: true, message };
}

/** Class page: several students into one class. */
export async function enrollClassAction(classId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  const studentIds = fd.getAll("studentId").map(String).slice(0, 200);
  return enrolled(await enrollStudents(a, { classId, termId: str(fd, "termId", 40), studentIds, startsOn: str(fd, "startsOn", 10) }));
}
/** Student page: one student; the option value is "classId:termId". */
export async function enrollStudentAction(studentId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  const [classId = "", termId = ""] = str(fd, "placement", 80).split(":");
  if (!classId) return { fieldErrors: { placement: ["Choose a class and term."] } };
  return enrolled(await enrollStudents(a, { classId, termId, studentIds: [studentId], startsOn: str(fd, "startsOn", 10) }));
}
export async function changeClassAction(enrollmentId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return done(await changeClass(a, enrollmentId, { classId: str(fd, "classId", 40), onDate: str(fd, "onDate", 10) }), "Class changed.");
}
export async function endEnrollmentAction(enrollmentId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  const kind = str(fd, "kind", 10) as EndKind;
  return done(
    await endEnrollment(a, enrollmentId, kind, { reason: str(fd, "reason", 500), endsOn: str(fd, "endsOn", 10) }),
    kind === "cancel" ? "Enrollment cancelled." : "Enrollment completed.",
  );
}
