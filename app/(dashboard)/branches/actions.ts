"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { createBranch, deleteBranch, transitionBranch, updateBranchDetails, type BranchFieldErrors } from "@/src/modules/branches/commands";
import { BRANCH_ACTIONS, TRANSITIONS, type BranchAction } from "@/src/modules/branches/lifecycle";
import { cancelBranchChange, decideBranchChange, requestBranchChange } from "@/src/modules/branches/change-requests";

export type BranchFormState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: BranchFieldErrors;
  /** The lifecycle action that produced this state, so the form can reopen it on an error. */
  action?: string;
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

export async function createBranchAction(_prev: BranchFormState, fd: FormData): Promise<BranchFormState> {
  const access = await requireAccess();
  const result = await createBranch(access, { code: str(fd, "code"), ...details(fd) });
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors };
  refresh();
  redirect(`/branches/${result.branchId}?created=1`);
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

/* BR-07 change requests */

export async function requestChangeAction(branchId: string, _prev: BranchFormState, fd: FormData): Promise<BranchFormState> {
  const access = await requireAccess();
  const { name, address, phone, email } = details(fd);
  const result = await requestBranchChange(access, branchId, { name, address, phone, email }, str(fd, "reason"));
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors };
  refresh();
  return { ok: true, message: "Change request sent to Main Center." };
}

export async function decideChangeAction(requestId: string, _prev: BranchFormState, fd: FormData): Promise<BranchFormState> {
  const access = await requireAccess();
  const action = str(fd, "action");
  if (action !== "approve" && action !== "reject") return { error: "Unknown decision." };
  const result = await decideBranchChange(access, requestId, action, str(fd, "reason"));
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors, action };
  refresh();
  return { ok: true, message: action === "approve" ? "Change approved and applied." : "Change request rejected." };
}

export async function cancelChangeAction(requestId: string): Promise<BranchFormState> {
  const access = await requireAccess();
  const result = await cancelBranchChange(access, requestId);
  if (!result.ok) return { error: result.error };
  refresh();
  return { ok: true, message: "Change request cancelled." };
}

export async function deleteBranchAction(branchId: string, code: string, _prev: BranchFormState, fd: FormData): Promise<BranchFormState> {
  const access = await requireAccess();
  const result = await deleteBranch(access, branchId, str(fd, "reason"));
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors };
  refresh();
  redirect(`/branches?deleted=${encodeURIComponent(code)}`);
}
