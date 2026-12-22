"use client";

import { useActionState, useState } from "react";
import { LoaderCircle } from "lucide-react";
import type { UserStatus } from "@/src/shared/db/schema";
import { changeStatusAction, type FormState } from "../actions";
import { ErrorAlert, SuccessAlert, inputClass, secondaryButton } from "@/src/shared/ui/form";

type Op = "suspend" | "deactivate" | "reactivate";

const OPS: Record<Op, { label: string; from: UserStatus[]; explain: string }> = {
  suspend: { label: "Suspend", from: ["ACTIVE"], explain: "Signs the person out everywhere and blocks sign-in until reactivated." },
  deactivate: {
    label: "Deactivate",
    from: ["INVITED", "ACTIVE", "SUSPENDED"],
    explain: "For people who have left. History is kept; the account can be reactivated later.",
  },
  reactivate: { label: "Reactivate", from: ["SUSPENDED", "DISABLED"], explain: "Allows the person to sign in again." },
};

export function StatusForm({ userId, status }: { userId: string; status: UserStatus }) {
  const [state, formAction, pending] = useActionState(changeStatusAction.bind(null, userId), {} as FormState);
  const [chosen, setChosen] = useState<Op | null>(null);
  const available = (Object.keys(OPS) as Op[]).filter((op) => OPS[op].from.includes(status));

  return (
    <div className="space-y-3">
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}
      {state.ok && state.message && <SuccessAlert>{state.message}</SuccessAlert>}

      {/* After a successful change the page refreshes with the new status, so the chosen action is no longer offered. */}
      {chosen === null || !available.includes(chosen) ? (
        <div className="flex flex-wrap gap-2">
          {available.map((op) => (
            <button key={op} type="button" onClick={() => setChosen(op)} className={secondaryButton}>
              {OPS[op].label}
            </button>
          ))}
        </div>
      ) : (
        <form action={formAction} className="space-y-3 rounded-xl border border-slate-200 p-4">
          <input type="hidden" name="op" value={chosen} />
          <p className="text-sm font-medium text-slate-900">{OPS[chosen].label} this account?</p>
          <p className="text-sm text-slate-600">{OPS[chosen].explain}</p>
          <label htmlFor="reason" className="block text-sm font-medium text-slate-800">
            Reason <span className="font-normal text-slate-500">(saved in the audit log)</span>
          </label>
          <textarea id="reason" name="reason" rows={2} maxLength={500} className={inputClass} />
          <div className="flex gap-2">
            <button type="submit" disabled={pending} className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60">
              {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />}
              Confirm {OPS[chosen].label.toLowerCase()}
            </button>
            <button type="button" onClick={() => setChosen(null)} className={secondaryButton}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
