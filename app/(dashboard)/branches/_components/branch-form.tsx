"use client";

import { useActionState } from "react";
import { LoaderCircle, Save, Send } from "lucide-react";
import { ErrorAlert, FieldError, SuccessAlert, inputClass, primaryButton } from "@/src/shared/ui/form";
import type { BranchFormState } from "../actions";

export type BranchValues = {
  code?: string;
  name?: string;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  requestedStartDate?: string | null;
};

/**
 * New-branch form, details form (edit, Main Center) and change-request form
 * (change, Branch Admins: BR-07). The code is fixed once submitted.
 */
export function BranchForm({
  action,
  values = {},
  mode,
  direct = false,
}: {
  action: (prev: BranchFormState, fd: FormData) => Promise<BranchFormState>;
  values?: BranchValues;
  mode: "new" | "edit" | "change";
  /** New branch opens immediately (Main Center) instead of waiting for approval. */
  direct?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {} as BranchFormState);
  const fe = state.fieldErrors ?? {};
  const field = (name: keyof BranchValues) => ({
    id: name,
    name,
    defaultValue: values[name] ?? "",
    "aria-invalid": fe[name] ? true : undefined,
    "aria-describedby": fe[name] ? `${name}-error` : undefined,
    className: inputClass,
  });

  return (
    <form action={formAction} noValidate className="space-y-5" key={JSON.stringify(values)}>
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}
      {state.ok && state.message && <SuccessAlert>{state.message}</SuccessAlert>}

      <div className="grid gap-4 sm:grid-cols-2">
        {mode === "new" && (
          <div>
            <Label htmlFor="code" hint="Unique and permanent, e.g. HGA-01.">Branch code</Label>
            <input {...field("code")} required maxLength={30} autoCapitalize="characters" spellCheck={false} placeholder="HGA-01" className={`${inputClass} uppercase`} />
            <FieldError id="code-error" errors={fe.code} />
          </div>
        )}
        <div className={mode === "new" ? "" : "sm:col-span-2"}>
          <Label htmlFor="name">Branch name</Label>
          <input {...field("name")} required maxLength={160} placeholder="e.g. Hargeisa Center" />
          <FieldError id="name-error" errors={fe.name} />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="address">Location</Label>
          <textarea {...field("address")} rows={2} maxLength={500} placeholder="Street, district, city" />
          <FieldError id="address-error" errors={fe.address} />
        </div>
        <div>
          <Label htmlFor="phone">Phone</Label>
          <input {...field("phone")} type="tel" maxLength={40} placeholder="+252 …" />
          <FieldError id="phone-error" errors={fe.phone} />
        </div>
        <div>
          <Label htmlFor="email">Email</Label>
          <input {...field("email")} type="email" maxLength={255} placeholder="branch@example.org" />
          <FieldError id="email-error" errors={fe.email} />
        </div>
        {mode === "change" ? (
          <div className="sm:col-span-2">
            <Label htmlFor="reason" hint="Main Center sees this when deciding.">Why is the change needed?</Label>
            <textarea
              id="reason"
              name="reason"
              rows={2}
              maxLength={1000}
              required
              aria-invalid={fe.reason ? true : undefined}
              aria-describedby={fe.reason ? "reason-error" : undefined}
              className={inputClass}
            />
            <FieldError id="reason-error" errors={fe.reason} />
          </div>
        ) : (
          <div>
            <Label htmlFor="requestedStartDate">Requested start date</Label>
            <input {...field("requestedStartDate")} type="date" />
            <FieldError id="requestedStartDate-error" errors={fe.requestedStartDate} />
          </div>
        )}
      </div>

      <div className="flex justify-end border-t border-slate-100 pt-5">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? (
            <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />
          ) : mode !== "edit" ? (
            <Send aria-hidden className="h-4 w-4" />
          ) : (
            <Save aria-hidden className="h-4 w-4" />
          )}
          {pending ? "Saving…" : mode === "edit" ? "Save details" : mode === "change" ? "Send change request" : direct ? "Create branch" : "Send for approval"}
        </button>
      </div>
    </form>
  );
}

function Label({ htmlFor, hint, children }: { htmlFor: string; hint?: string; children: React.ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-slate-800">
      {children}
      {hint && <span className="ml-1.5 font-normal text-slate-500">{hint}</span>}
    </label>
  );
}
