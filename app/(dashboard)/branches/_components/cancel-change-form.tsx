"use client";

import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";
import { ErrorAlert, secondaryButton } from "@/src/shared/ui/form";
import type { BranchFormState } from "../actions";

/** Lets the requester withdraw their open change request. */
export function CancelChangeForm({ cancel }: { cancel: (prev: BranchFormState) => Promise<BranchFormState> }) {
  const [state, formAction, pending] = useActionState(cancel, {} as BranchFormState);
  return (
    <form action={formAction} className="space-y-2">
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}
      <button type="submit" disabled={pending} className={secondaryButton}>
        {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />}
        Cancel request
      </button>
    </form>
  );
}
