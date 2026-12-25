"use client";

import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";
import { ErrorAlert, FieldError, SuccessAlert, inputClass } from "./form";

/** The part of a form state the decision panel reads. */
export type DecisionState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: { reason?: string[] };
  /** The action that produced this state, so its panel reopens on an error. */
  action?: string;
};

type ActionInfo = { action: string; label: string; explain: string; reasonRequired: boolean };

/**
 * One disclosure per allowed action (branch lifecycle, change decisions, student status); opening it shows a confirm step with a reason.
 * Native <details name> makes them exclusive and keeps the form usable without JavaScript.
 */
export function DecisionForm({
  submit,
  actions,
  group = "branch-decision",
}: {
  submit: (prev: DecisionState, fd: FormData) => Promise<DecisionState>;
  actions: ActionInfo[];
  /** Name shared by the disclosures, so only one opens at a time; unique per form on a page. */
  group?: string;
}) {
  const [state, formAction, pending] = useActionState(submit, {} as DecisionState);

  return (
    <div className="space-y-3">
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}
      {state.ok && state.message && <SuccessAlert>{state.message}</SuccessAlert>}
      <div className="space-y-2">
        {actions.map((a) => {
          const failed = !state.ok && state.action === a.action;
          const reasonErrors = failed ? state.fieldErrors?.reason : undefined;
          const id = `${group}-reason-${a.action}`;
          return (
            <details key={a.action} name={group} open={failed || undefined} className="group rounded-xl border border-slate-200">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-sky-50 group-open:rounded-b-none group-open:bg-sky-50">
                {a.label}
                <span className="text-xs font-normal text-slate-500 group-open:hidden">Choose</span>
              </summary>
              <form action={formAction} className="space-y-3 border-t border-slate-200 p-4">
                <input type="hidden" name="action" value={a.action} />
                <p className="text-sm text-slate-600">{a.explain}</p>
                <label htmlFor={id} className="block text-sm font-medium text-slate-800">
                  Reason <span className="font-normal text-slate-500">{a.reasonRequired ? "(required)" : "(optional)"}</span>
                </label>
                <textarea
                  id={id}
                  name="reason"
                  rows={2}
                  maxLength={1000}
                  required={a.reasonRequired}
                  aria-invalid={reasonErrors ? true : undefined}
                  aria-describedby={reasonErrors ? `${id}-error` : undefined}
                  className={inputClass}
                />
                <FieldError id={`${id}-error`} errors={reasonErrors} />
                <button
                  type="submit"
                  disabled={pending}
                  className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
                >
                  {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />}
                  Confirm: {a.label.toLowerCase()}
                </button>
              </form>
            </details>
          );
        })}
      </div>
    </div>
  );
}
