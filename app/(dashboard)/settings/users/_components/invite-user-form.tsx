"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { LoaderCircle, UserPlus } from "lucide-react";
import { createUserAction, type FormState } from "../actions";
import { AccessFields, type BranchOption, type RoleOption } from "./access-fields";
import { CopyLink } from "./copy-link";
import { ErrorAlert, FieldError, SuccessAlert, inputClass, primaryButton, secondaryButton } from "@/src/shared/ui/form";

type Props = { roles: RoleOption[]; branches: BranchOption[]; canCreateMainCenter: boolean };

/** Remounting the inner form (new key) gives a fresh, empty form for the next invitation. */
export function InviteUserForm(props: Props) {
  const [round, setRound] = useState(0);
  return <InviteForm key={round} {...props} onDone={() => setRound((r) => r + 1)} />;
}

function InviteForm({ roles, branches, canCreateMainCenter, onDone }: Props & { onDone: () => void }) {
  const [state, formAction, pending] = useActionState(createUserAction, {} as FormState);
  const [isMainCenter, setIsMainCenter] = useState(false);
  const fe = state.fieldErrors ?? {};

  if (state.ok && state.link) {
    return (
      <div className="space-y-4">
        <SuccessAlert>The account was created. It becomes active when the person sets a password with this link.</SuccessAlert>
        <CopyLink {...state.link} />
        <div className="flex flex-wrap gap-2">
          <Link href={`/settings/users/${state.userId}`} className={primaryButton}>
            Open the account
          </Link>
          <button type="button" onClick={onDone} className={secondaryButton}>
            Invite someone else
          </button>
        </div>
      </div>
    );
  }

  return (
    <form action={formAction} noValidate className="space-y-6">
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="fullName" label="Full name" errors={fe.fullName}>
          <input id="fullName" name="fullName" required autoComplete="off" maxLength={180} placeholder="e.g. Amina Yusuf"
            aria-invalid={fe.fullName ? true : undefined} aria-describedby={fe.fullName ? "fullName-error" : undefined} className={inputClass} />
        </Field>
        <Field id="username" label="Username" hint="Used to sign in. Lowercase letters, numbers, dots or dashes." errors={fe.username}>
          <input id="username" name="username" required autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={40} placeholder="e.g. amina.yusuf"
            aria-invalid={fe.username ? true : undefined} aria-describedby={fe.username ? "username-error" : "username-hint"} className={inputClass} />
        </Field>
        <Field id="email" label="Email (optional)" errors={fe.email}>
          <input id="email" name="email" type="email" autoComplete="off" maxLength={255} placeholder="name@example.com"
            aria-invalid={fe.email ? true : undefined} aria-describedby={fe.email ? "email-error" : undefined} className={inputClass} />
        </Field>
        {canCreateMainCenter && (
          <div className="flex items-end">
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 px-3.5 py-3">
              <input type="checkbox" name="isMainCenter" checked={isMainCenter} onChange={(e) => setIsMainCenter(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-500" />
              <span className="text-sm">
                <span className="font-medium text-slate-900">Main Center account</span>
                <span className="block text-xs text-slate-500">Needed for institution-wide roles.</span>
              </span>
            </label>
          </div>
        )}
      </div>

      <div className="border-t border-slate-100 pt-5">
        <AccessFields roles={roles} branches={branches} isMainCenter={isMainCenter} roleErrors={fe.roleCodes} branchErrors={fe.branchIds} />
      </div>

      <div className="flex justify-end border-t border-slate-100 pt-5">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <UserPlus aria-hidden className="h-4 w-4" />}
          {pending ? "Creating…" : "Create account and get link"}
        </button>
      </div>
    </form>
  );
}

function Field({ id, label, hint, errors, children }: { id: string; label: string; hint?: string; errors?: string[]; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-800">{label}</label>
      {children}
      {hint && !errors?.length && <p id={`${id}-hint`} className="mt-1.5 text-xs text-slate-500">{hint}</p>}
      <FieldError id={`${id}-error`} errors={errors} />
    </div>
  );
}
