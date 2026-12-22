"use server";

import { revalidatePath } from "next/cache";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import {
  changeUserStatus,
  createUser,
  issueSignInLink,
  updateUserAccess,
  type FieldErrors,
  type StatusAction,
} from "@/src/modules/identity/users/commands";
import { app } from "@/src/shared/config";

/**
 * Thin Server Action layer: read the form, call the use case (which does every
 * permission, scope and delegation check), and refresh the pages.
 */

export type FormState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: FieldErrors;
  /** One-time sign-in link, shown once to the administrator. */
  link?: { url: string; expiresAt: string; purpose: "INVITE" | "RESET" };
  userId?: string;
};

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").slice(0, 500);
const list = (fd: FormData, key: string) => fd.getAll(key).map((v) => String(v).slice(0, 80)).slice(0, 100);
const inviteUrl = (token: string) => `${app.url}/invite/${token}`;
const refreshUsers = () => revalidatePath("/settings/users", "layout");

export async function createUserAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const access = await requireAccess();
  const result = await createUser(access, {
    username: str(fd, "username"),
    fullName: str(fd, "fullName"),
    email: str(fd, "email"),
    isMainCenter: fd.get("isMainCenter") === "on",
    roleCodes: list(fd, "roleCodes"),
    branchIds: list(fd, "branchIds"),
  });
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors };
  refreshUsers();
  return {
    ok: true,
    userId: result.userId,
    link: { url: inviteUrl(result.token), expiresAt: result.expiresAt.toISOString(), purpose: "INVITE" },
  };
}

export async function updateAccessAction(userId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const access = await requireAccess();
  const result = await updateUserAccess(access, userId, {
    roleCodes: list(fd, "roleCodes"),
    branchIds: list(fd, "branchIds"),
  });
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors };
  refreshUsers();
  return { ok: true, message: result.changed ? "Roles and branches saved." : "Nothing changed." };
}

const STATUS_MESSAGES: Record<StatusAction, string> = {
  suspend: "Account suspended. The person has been signed out everywhere.",
  deactivate: "Account deactivated. The person has been signed out everywhere.",
  reactivate: "Account reactivated.",
};

export async function changeStatusAction(userId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const access = await requireAccess();
  const op = str(fd, "op");
  if (op !== "suspend" && op !== "deactivate" && op !== "reactivate") return { error: "Unknown action." };
  const result = await changeUserStatus(access, userId, op, str(fd, "reason"));
  if (!result.ok) return { error: result.error };
  refreshUsers();
  return { ok: true, message: STATUS_MESSAGES[op] };
}

export async function issueLinkAction(userId: string): Promise<FormState> {
  const access = await requireAccess();
  const result = await issueSignInLink(access, userId);
  if (!result.ok) return { error: result.error };
  refreshUsers();
  return {
    ok: true,
    link: { url: inviteUrl(result.token), expiresAt: result.expiresAt.toISOString(), purpose: result.purpose },
  };
}
