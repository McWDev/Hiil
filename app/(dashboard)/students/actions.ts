"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import {
  changeStudentStatus,
  registerStudent,
  updateStudent,
  type DuplicateWarning,
  type ProfileInput,
  type StudentFieldErrors,
} from "@/src/modules/students/commands";
import { readPhoto } from "@/src/modules/students/photo";
import { STATUS_ACTION } from "@/src/modules/students/rules";
import {
  approveTransfer,
  cancelTransfer,
  rejectTransfer,
  requestTransfer,
  type TransferResult,
} from "@/src/modules/students/transfers";
import type { ActionState } from "@/src/shared/ui/action-form";
import { studentStatuses, type StudentStatus } from "@/src/shared/db/schema";

export type StudentFormState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: StudentFieldErrors;
  /** Set when a possible duplicate needs confirming before registering. */
  duplicate?: DuplicateWarning;
  action?: string;
  /** What was submitted, so the form can be refilled after an error (React resets it). */
  values?: Record<string, string>;
};

const str = (fd: FormData, key: string, max = 500) => String(fd.get(key) ?? "").slice(0, max);
const profile = (fd: FormData): ProfileInput => ({
  studentNumber: str(fd, "studentNumber", 60),
  fullName: str(fd, "fullName", 300),
  dateOfBirth: str(fd, "dateOfBirth"),
  placeOfBirth: str(fd, "placeOfBirth"),
  gender: str(fd, "gender") as ProfileInput["gender"],
  bloodType: str(fd, "bloodType", 20) as ProfileInput["bloodType"],
  educationLevel: str(fd, "educationLevel", 40) as ProfileInput["educationLevel"],
  orphanStatus: str(fd, "orphanStatus", 40) as ProfileInput["orphanStatus"],
  previousSchool: str(fd, "previousSchool", 300),
  phone: str(fd, "phone"),
  email: str(fd, "email"),
  address: str(fd, "address"),
  guardianName: str(fd, "guardianName"),
  guardianRelationship: str(fd, "guardianRelationship"),
  guardianPhone: str(fd, "guardianPhone"),
  admissionDate: str(fd, "admissionDate"),
});
const refresh = () => {
  revalidatePath("/students", "layout");
  revalidatePath("/dashboard");
};

export async function registerStudentAction(_prev: StudentFormState, fd: FormData): Promise<StudentFormState> {
  const access = await requireAccess();
  const input = { ...profile(fd), branchId: str(fd, "branchId", 40) };
  const photo = await readPhoto(fd.get("photo"));
  if (photo && "error" in photo) return { fieldErrors: { photo: [photo.error] }, values: input };
  const result = await registerStudent(access, input, { confirmDuplicate: fd.get("confirmDuplicate") === "1", photo });
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors, duplicate: result.duplicate, values: input };
  refresh();
  redirect(`/students/${result.studentId}?registered=1`);
}

export async function updateStudentAction(studentId: string, _prev: StudentFormState, fd: FormData): Promise<StudentFormState> {
  const access = await requireAccess();
  const input = profile(fd);
  const photo = await readPhoto(fd.get("photo"));
  if (photo && "error" in photo) return { fieldErrors: { photo: [photo.error] }, values: input };
  const result = await updateStudent(access, studentId, input, { photo, removePhoto: fd.get("removePhoto") === "1" });
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors, values: input };
  refresh();
  return { ok: true, message: result.changed ? "Profile saved." : "Nothing changed." };
}

export async function changeStudentStatusAction(studentId: string, _prev: StudentFormState, fd: FormData): Promise<StudentFormState> {
  const access = await requireAccess();
  const to = str(fd, "action", 20) as StudentStatus;
  if (!studentStatuses.includes(to)) return { error: "Unknown status." };
  const result = await changeStudentStatus(access, studentId, to, str(fd, "reason", 1000));
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors, action: to };
  refresh();
  return { ok: true, message: `Status changed: ${STATUS_ACTION[to].label.toLowerCase()}.` };
}

/* Transfers (ST-07) ------------------------------------------------- */

function transferDone(r: TransferResult, message: string): ActionState {
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors };
  revalidatePath("/students", "layout");
  revalidatePath("/academics", "layout");
  revalidatePath("/dashboard");
  return { ok: true, message };
}
export async function requestTransferAction(studentId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return transferDone(
    await requestTransfer(a, studentId, { toBranchId: str(fd, "toBranchId", 40), reason: str(fd, "reason", 1000) }),
    "Transfer requested. Main Center will decide.",
  );
}
export async function cancelTransferAction(transferId: string) {
  const a = await requireAccess();
  return transferDone(await cancelTransfer(a, transferId), "Transfer request withdrawn.");
}
export async function approveTransferAction(transferId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return transferDone(
    await approveTransfer(a, transferId, { reason: str(fd, "reason", 1000), placement: str(fd, "placement", 80) }),
    "Transfer approved. The student now belongs to the new branch.",
  );
}
export async function rejectTransferAction(transferId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return transferDone(await rejectTransfer(a, transferId, str(fd, "reason", 1000)), "Transfer rejected.");
}
