"use client";

import { useActionState } from "react";
import { Link2, LoaderCircle } from "lucide-react";
import { issueLinkAction, type FormState } from "../actions";
import { CopyLink } from "./copy-link";
import { ErrorAlert, secondaryButton } from "@/src/shared/ui/form";

export function LinkPanel({ userId, isInvite }: { userId: string; isInvite: boolean }) {
  const [state, formAction, pending] = useActionState(issueLinkAction.bind(null, userId), {} as FormState);
  return (
    <div className="space-y-3">
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}
      {state.link ? (
        <CopyLink {...state.link} />
      ) : (
        <form action={formAction}>
          <button type="submit" disabled={pending} className={secondaryButton}>
            {pending ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <Link2 aria-hidden className="h-4 w-4" />}
            {isInvite ? "Create a new invitation link" : "Create a password reset link"}
          </button>
        </form>
      )}
    </div>
  );
}
