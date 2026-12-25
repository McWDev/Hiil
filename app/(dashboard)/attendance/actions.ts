"use server";

import { revalidatePath } from "next/cache";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { saveRegister, type Mark, type SaveMode } from "@/src/modules/attendance/registers";

export type RegisterState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Partial<Record<"reason" | "marks", string[]>>;
  /** Students still without a mark (highlighted in the form). */
  missing?: string[];
};

/** Reads "status:<studentId>" and "note:<studentId>" fields from the register form. */
function marksFrom(fd: FormData): Mark[] {
  const marks: Mark[] = [];
  for (const [key, value] of fd.entries()) {
    if (!key.startsWith("status:") || typeof value !== "string") continue;
    const studentId = key.slice(7, 50);
    marks.push({ studentId, status: value.slice(0, 20), note: String(fd.get(`note:${studentId}`) ?? "").slice(0, 400) });
  }
  return marks;
}

export async function saveRegisterAction(classId: string, day: string, _p: RegisterState, fd: FormData): Promise<RegisterState> {
  const access = await requireAccess();
  const mode = String(fd.get("mode") ?? "") as SaveMode;
  const r = await saveRegister(access, classId, day, marksFrom(fd), { mode, reason: String(fd.get("reason") ?? "").slice(0, 600) });
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors, missing: r.missing };
  revalidatePath("/attendance", "layout");
  revalidatePath("/students", "layout");
  const what = mode === "correct" ? "Correction saved" : mode === "submit" ? "Register submitted" : "Draft saved";
  return { ok: true, message: `${what}${r.changed ? ` (${r.changed} mark${r.changed === 1 ? "" : "s"} changed)` : ""}.` };
}
