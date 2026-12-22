"use client";

import { useActionState } from "react";
import { LoaderCircle, Save } from "lucide-react";
import { updateAccessAction, type FormState } from "../actions";
import { AccessFields, type BranchOption, type RoleOption } from "./access-fields";
import { ErrorAlert, SuccessAlert, primaryButton } from "@/src/shared/ui/form";

export function AccessForm({
  userId,
  roles,
  branches,
  isMainCenter,
  currentRoles,
  currentBranches,
}: {
  userId: string;
  roles: RoleOption[];
  branches: BranchOption[];
  isMainCenter: boolean;
  currentRoles: string[];
  currentBranches: string[];
}) {
  const [state, formAction, pending] = useActionState(updateAccessAction.bind(null, userId), {} as FormState);
  return (
    // key: re-mount with the saved values after a successful save (React resets uncontrolled forms).
    <form action={formAction} className="space-y-5" key={`${currentRoles.join()}|${currentBranches.join()}`}>
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}
      {state.ok && state.message && <SuccessAlert>{state.message}</SuccessAlert>}
      <AccessFields
        roles={roles}
        branches={branches}
        isMainCenter={isMainCenter}
        defaultRoles={currentRoles}
        defaultBranches={currentBranches}
        roleErrors={state.fieldErrors?.roleCodes}
        branchErrors={state.fieldErrors?.branchIds}
      />
      <div className="flex justify-end">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <Save aria-hidden className="h-4 w-4" />}
          {pending ? "Saving…" : "Save roles and branches"}
        </button>
      </div>
    </form>
  );
}
