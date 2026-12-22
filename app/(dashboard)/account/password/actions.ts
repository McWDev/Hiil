"use server";

import * as z from "zod";
import { requireSession } from "@/src/shared/auth/dal";
import { PASSWORD_MAX_LENGTH } from "@/src/shared/auth/password-policy";
import { createSession, setSessionCookie } from "@/src/shared/auth/session";
import { getClientInfo } from "@/src/shared/http/client-info";
import { CHANGE_WINDOW_MINUTES, changeUserPassword } from "@/src/modules/identity/change-password";

export type ChangePasswordState = {
  success?: boolean;
  error?: string;
  fieldErrors?: { currentPassword?: string[]; newPassword?: string[]; confirmPassword?: string[] };
};

const Schema = z
  .object({
    currentPassword: z
      .string()
      .min(1, { error: "Enter your current password." })
      .max(PASSWORD_MAX_LENGTH, { error: "Too long." }),
    newPassword: z.string().min(1, { error: "Enter a new password." }).max(PASSWORD_MAX_LENGTH, { error: "Too long." }),
    confirmPassword: z.string().max(PASSWORD_MAX_LENGTH, { error: "Too long." }),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    error: "The passwords do not match.",
    path: ["confirmPassword"],
  });

export async function changePassword(
  _prev: ChangePasswordState,
  formData: FormData,
): Promise<ChangePasswordState> {
  const session = await requireSession(); // the real auth check: never trust the page alone

  const parsed = Schema.safeParse({
    currentPassword: formData.get("currentPassword") ?? "",
    newPassword: formData.get("newPassword") ?? "",
    confirmPassword: formData.get("confirmPassword") ?? "",
  });
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  const client = await getClientInfo();
  const result = await changeUserPassword({
    userId: session.user.id,
    currentPassword: parsed.data.currentPassword,
    newPassword: parsed.data.newPassword,
    ...client,
  });

  if (!result.ok) {
    switch (result.reason) {
      case "wrong_current":
        return { fieldErrors: { currentPassword: ["Your current password is not correct."] } };
      case "weak":
        return { fieldErrors: { newPassword: result.problems } };
      case "same_as_current":
        return { fieldErrors: { newPassword: ["Choose a password you are not using now."] } };
      case "rate_limited":
        return {
          error: `Too many incorrect attempts. Please wait ${CHANGE_WINDOW_MINUTES} minutes and try again.`,
        };
      default:
        return { error: "Your password could not be changed. Please contact the Main Center." };
    }
  }

  // Every session (including this one) was revoked; keep this browser signed in with a fresh session.
  const { token, expiresAt } = await createSession(session.user.id, client);
  await setSessionCookie(token, expiresAt);
  return { success: true };
}
