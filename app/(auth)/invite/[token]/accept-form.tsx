"use client";

import { useActionState, useState } from "react";
import { Check, Circle, CircleAlert, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, passwordPolicyErrors } from "@/src/shared/auth/password-policy";
import { acceptInviteAction, type AcceptState } from "./actions";

const inputClass =
  "block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-12 text-slate-900 shadow-sm outline-none transition focus:border-sky-500 focus:ring-4 focus:ring-sky-100 aria-invalid:border-amber-500 aria-invalid:ring-amber-100";

export function AcceptForm({ token, username }: { token: string; username: string }) {
  const [state, formAction, pending] = useActionState(acceptInviteAction.bind(null, token), {} as AcceptState);
  const [show, setShow] = useState(false);
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const problems = passwordPolicyErrors(pw, { username });
  const checks = [
    { ok: pw.length >= PASSWORD_MIN_LENGTH, label: `At least ${PASSWORD_MIN_LENGTH} characters` },
    { ok: pw.length > 0 && problems.length === 0, label: "Not common, varied, and without your username" },
    { ok: confirm.length > 0 && confirm === pw, label: "Both passwords match" },
  ];
  const pwErr = state.fieldErrors?.password;
  const cfErr = state.fieldErrors?.confirm;

  return (
    <form action={formAction} onReset={() => { setPw(""); setConfirm(""); }} noValidate className="space-y-5">
      {state.error && (
        <div role="alert" className="flex gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
          <CircleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>{state.error}</span>
        </div>
      )}
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
      {(["password", "confirm"] as const).map((name) => {
        const err = name === "password" ? pwErr : cfErr;
        return (
          <div key={name}>
            <label htmlFor={name} className="mb-1.5 block text-sm font-medium text-slate-800">
              {name === "password" ? "New password" : "Confirm password"}
            </label>
            <div className="relative">
              <input
                id={name}
                name={name}
                type={show ? "text" : "password"}
                autoComplete="new-password"
                maxLength={PASSWORD_MAX_LENGTH}
                required
                autoFocus={name === "password"}
                onChange={(e) => (name === "password" ? setPw : setConfirm)(e.target.value)}
                aria-invalid={err ? true : undefined}
                aria-describedby={err ? `${name}-error` : undefined}
                className={inputClass}
              />
              {name === "password" && (
                <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide passwords" : "Show passwords"} aria-pressed={show}
                  className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-slate-500 hover:text-slate-800">
                  {show ? <EyeOff aria-hidden className="h-[18px] w-[18px]" /> : <Eye aria-hidden className="h-[18px] w-[18px]" />}
                </button>
              )}
            </div>
            {err && (
              <div id={`${name}-error`} className="mt-1.5 space-y-0.5 text-sm text-amber-800">
                {err.map((e) => <p key={e}>{e}</p>)}
              </div>
            )}
          </div>
        );
      })}
      <ul className="space-y-1.5 text-sm" aria-label="Password requirements">
        {checks.map((c) => (
          <li key={c.label} className={`flex items-center gap-2 ${c.ok ? "text-emerald-700" : "text-slate-500"}`}>
            {c.ok ? <Check aria-hidden className="h-4 w-4" /> : <Circle aria-hidden className="h-3.5 w-3.5" />}
            {c.label}
            <span className="sr-only">{c.ok ? "(met)" : "(not met yet)"}</span>
          </li>
        ))}
      </ul>
      <button type="submit" disabled={pending}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-sky-700/20 transition hover:bg-sky-800 disabled:opacity-70">
        {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />}
        {pending ? "Saving…" : "Set password"}
      </button>
    </form>
  );
}
