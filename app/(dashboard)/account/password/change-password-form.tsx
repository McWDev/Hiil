"use client";

import { useActionState, useState } from "react";
import { Check, CircleAlert, CircleCheck, Circle, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, passwordPolicyErrors } from "@/src/shared/auth/password-policy";
import { changePassword, type ChangePasswordState } from "./actions";

const initialState: ChangePasswordState = {};

const inputClass =
  "block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-12 text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:ring-4 focus:ring-sky-100 aria-invalid:border-amber-500 aria-invalid:ring-amber-100";

export function ChangePasswordForm({ username }: { username: string }) {
  const [state, formAction, pending] = useActionState(changePassword, initialState);
  const [show, setShow] = useState(false);
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");

  const problems = passwordPolicyErrors(newPw, { username });
  const checks = [
    { ok: newPw.length >= PASSWORD_MIN_LENGTH, label: `At least ${PASSWORD_MIN_LENGTH} characters` },
    { ok: newPw.length > 0 && problems.length === 0, label: "Not common, varied, and without your username" },
    { ok: confirmPw.length > 0 && confirmPw === newPw, label: "Both new passwords match" },
  ];

  return (
    <form
      action={formAction}
      // React resets the form after the action; keep the live hints in step.
      onReset={() => {
        setNewPw("");
        setConfirmPw("");
      }}
      noValidate
      className="space-y-5"
    >
      {state.success && (
        <div
          role="status"
          className="flex gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900"
        >
          <CircleCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>Your password was changed. You have been signed out on all other devices.</span>
        </div>
      )}
      {state.error && (
        <div
          role="alert"
          className="flex gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900"
        >
          <CircleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>{state.error}</span>
        </div>
      )}

      {/* Lets password managers associate the new password with this account. */}
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />

      <PasswordField
        id="currentPassword"
        label="Current password"
        autoComplete="current-password"
        show={show}
        errors={state.fieldErrors?.currentPassword}
      />
      <PasswordField
        id="newPassword"
        label="New password"
        autoComplete="new-password"
        show={show}
        errors={state.fieldErrors?.newPassword}
        onChange={setNewPw}
      />
      <PasswordField
        id="confirmPassword"
        label="Confirm new password"
        autoComplete="new-password"
        show={show}
        errors={state.fieldErrors?.confirmPassword}
        onChange={setConfirmPw}
      />

      <ul className="space-y-1.5 text-sm" aria-label="Password requirements">
        {checks.map((c) => (
          <li key={c.label} className={`flex items-center gap-2 ${c.ok ? "text-emerald-700" : "text-slate-500"}`}>
            {c.ok ? <Check aria-hidden className="h-4 w-4" /> : <Circle aria-hidden className="h-3.5 w-3.5" />}
            {c.label}
            <span className="sr-only">{c.ok ? "(met)" : "(not met yet)"}</span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-pressed={show}
          className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900"
        >
          {show ? <EyeOff aria-hidden className="h-4 w-4" /> : <Eye aria-hidden className="h-4 w-4" />}
          {show ? "Hide passwords" : "Show passwords"}
        </button>
        <button
          type="submit"
          disabled={pending}
          className="flex items-center justify-center gap-2 rounded-xl bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-sky-700/20 transition hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />}
          {pending ? "Saving…" : "Change password"}
        </button>
      </div>
    </form>
  );
}

function PasswordField({
  id,
  label,
  autoComplete,
  show,
  errors,
  onChange,
}: {
  id: string;
  label: string;
  autoComplete: string;
  show: boolean;
  errors?: string[];
  onChange?: (value: string) => void;
}) {
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-800">
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        maxLength={PASSWORD_MAX_LENGTH}
        required
        onChange={onChange ? (e) => onChange(e.target.value) : undefined}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={errors?.length ? errorId : undefined}
        className={inputClass}
      />
      {errors?.length ? (
        <div id={errorId} className="mt-1.5 space-y-0.5 text-sm text-amber-800">
          {errors.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
