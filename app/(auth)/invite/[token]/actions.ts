"use server";

import { redirect } from "next/navigation";
import { PASSWORD_MAX_LENGTH } from "@/src/shared/auth/password-policy";
import { getClientInfo } from "@/src/shared/http/client-info";
import { acceptInvitation } from "@/src/modules/identity/users/invitations";

export type AcceptState = { error?: string; fieldErrors?: { password?: string[]; confirm?: string[] } };

export async function acceptInviteAction(token: string, _prev: AcceptState, fd: FormData): Promise<AcceptState> {
  const password = String(fd.get("password") ?? "");
  const confirm = String(fd.get("confirm") ?? "");
  if (!password) return { fieldErrors: { password: ["Enter a password."] } };
  if (password.length > PASSWORD_MAX_LENGTH) return { fieldErrors: { password: ["Too long."] } };
  if (password !== confirm) return { fieldErrors: { confirm: ["The passwords do not match."] } };

  const result = await acceptInvitation({ token, password, ...(await getClientInfo()) });
  if (!result.ok) {
    if (result.reason === "weak") return { fieldErrors: { password: result.problems } };
    return { error: "This link is no longer valid. Ask your administrator for a new one." };
  }
  redirect("/login?activated=1");
}
