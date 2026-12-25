"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import { LoaderCircle } from "lucide-react";
import { ErrorAlert, SuccessAlert, primaryButton } from "./form";

export type ActionState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Partial<Record<string, string[]>>;
};

/**
 * A small form bound to a server action. Unlike a plain <form action>, it keeps
 * what was typed when the server answers with an error, and clears the form after
 * a success (resetOnSuccess). Without JavaScript it posts like a normal form.
 * Field errors are listed above the fields with their labels.
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  labels = {},
  resetOnSuccess = false,
  className = "space-y-4",
  buttonClass = primaryButton,
  inline = false,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  submitLabel: string;
  /** Field name → label, used when listing field errors. */
  labels?: Record<string, string>;
  resetOnSuccess?: boolean;
  className?: string;
  buttonClass?: string;
  /** Fields and button on one row. */
  inline?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {} as ActionState);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);

  const fieldMessages = Object.entries(state.fieldErrors ?? {}).flatMap(([k, msgs]) =>
    (msgs ?? []).map((m) => (labels[k] ? `${labels[k]}: ${m}` : m)),
  );

  return (
    <form
      ref={ref}
      action={formAction}
      onSubmit={(e) => {
        // Submit through the action without React's automatic reset, so input survives errors.
        e.preventDefault();
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => formAction(fd));
      }}
      className={className}
    >
      {(state.error || fieldMessages.length > 0) && (
        <ErrorAlert>
          {state.error}
          {fieldMessages.length > 0 && (
            <ul className={state.error ? "mt-1 list-disc pl-5" : "list-disc pl-5"}>
              {fieldMessages.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
        </ErrorAlert>
      )}
      {state.ok && state.message && <SuccessAlert>{state.message}</SuccessAlert>}
      <div className={inline ? "flex flex-wrap items-end gap-3" : "space-y-4"}>
        {children}
        <div className={inline ? "" : "flex justify-end"}>
          <button type="submit" disabled={pending} className={buttonClass}>
            {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />}
            {submitLabel}
          </button>
        </div>
      </div>
    </form>
  );
}
