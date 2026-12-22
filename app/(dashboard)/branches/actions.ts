"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { submitBranch, transitionBranch, updateBranchDetails, type BranchFieldErrors } from "@/src/modules/branches/commands";
import { BRANCH_ACTIONS, TRANSITIONS, type BranchAction } from "@/src/modules/branches/lifecycle";

export type BranchFormState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: BranchFieldErrors;
  /** The lifecycle action that produced this state, so the form can reopen it on an error. */
  action?: BranchAction;
};

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").slice(0, 1000);
const details = (fd: FormData) => ({
  name: str(fd, "name"),
  address: str(fd, "address"),
  phone: str(fd, "phone"),
  email: str(fd, "email"),
  requestedStartDate: str(fd, "requestedStartDate"),
});
const refresh = () => {
  revalidatePath("/branches", "layout");
  revalidatePath("/dashboard");
};

export async function submitBranchAction(_prev: BranchFormState, fd: FormData): Promise<BranchFormState> {
  const access = await requireAccess();
  const result = await submitBranch(access, { code: str(fd, "code"), ...details(fd) });
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors };
  refresh();
  redirect(`/branches/${result.branchId}?submitted=1`);
}

export async function updateBranchAction(branchId: string, _prev: BranchFormState, fd: FormData): Promise<BranchFormState> {
  const access = await requireAccess();
  const result = await updateBranchDetails(access, branchId, details(fd));
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors };
  refresh();
  return { ok: true, message: result.changed ? "Details saved." : "Nothing changed." };
}

export async function transitionBranchAction(branchId: string, _prev: BranchFormState, fd: FormData): Promise<BranchFormState> {
  const access = await requireAccess();
  const action = str(fd, "action") as BranchAction;
  if (!BRANCH_ACTIONS.includes(action)) return { error: "Unknown action." };
  const result = await transitionBranch(access, branchId, action, str(fd, "reason"));
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors, action };
  refresh();
  return { ok: true, message: `Branch ${TRANSITIONS[action].done}.` };
}
