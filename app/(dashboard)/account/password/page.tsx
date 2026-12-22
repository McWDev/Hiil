import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, KeyRound, ShieldCheck } from "lucide-react";
import { requireSession } from "@/src/shared/auth/dal";
import { ChangePasswordForm } from "./change-password-form";

export const metadata: Metadata = {
  title: "Change password · HAMS",
};

export default function ChangePasswordPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 rounded-lg text-sm text-slate-600 hover:text-sky-800"
        >
          <ArrowLeft aria-hidden className="h-4 w-4" /> Back to dashboard
        </Link>
        <div className="mt-4 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
            <KeyRound aria-hidden className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Change password</h1>
            <p className="text-sm text-slate-600">Choose a long password you do not use anywhere else.</p>
          </div>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <Suspense fallback={<div className="h-80 animate-pulse rounded-xl bg-slate-50" />}>
          <FormGate />
        </Suspense>
      </section>

      <p className="flex items-start gap-2 text-sm text-slate-500">
        <ShieldCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
        After the change you stay signed in here, and every other device is signed out.
      </p>
    </main>
  );
}

async function FormGate() {
  const session = await requireSession();
  return <ChangePasswordForm username={session.user.username} />;
}
