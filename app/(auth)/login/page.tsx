import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Building2, GraduationCap, ShieldCheck } from "lucide-react";
import { getCurrentSession } from "@/src/shared/auth/dal";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Sign in · HAMS",
};

const HIGHLIGHTS = [
  { icon: Building2, text: "All branches in one place, governed by the Main Center" },
  { icon: GraduationCap, text: "Students, academics, attendance and exams" },
  { icon: ShieldCheck, text: "Secure accounts with full activity history" },
];

/**
 * Static shell (prerendered) + a request-time gate behind <Suspense>.
 * With Cache Components, anything reading cookies/searchParams must stream.
 */
export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-2">
      {/* Brand panel (desktop) */}
      <section className="relative hidden overflow-hidden bg-linear-to-br from-sky-100 via-sky-50 to-blue-100 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div aria-hidden className="absolute -top-24 -left-24 h-80 w-80 rounded-full bg-sky-200/60 blur-3xl" />
        <div aria-hidden className="absolute -right-20 -bottom-24 h-96 w-96 rounded-full bg-blue-200/50 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <Logo />
          <span className="text-lg font-semibold text-slate-900">HAMS</span>
        </div>

        <div className="relative max-w-md">
          <h2 className="text-3xl leading-tight font-semibold text-slate-900">
            One system for every branch of your institution.
          </h2>
          <ul className="mt-8 space-y-4">
            {HIGHLIGHTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-slate-700">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/80 shadow-sm">
                  <Icon aria-hidden className="h-5 w-5 text-sky-600" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-sm text-slate-500">Hiil Aid Management System</p>
      </section>

      {/* Sign-in form */}
      <section className="flex items-center justify-center bg-linear-to-b from-sky-50 to-white px-4 py-12 lg:bg-none">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          <h1 className="text-2xl font-semibold text-slate-900">Welcome back</h1>
          <p className="mt-1 text-sm text-slate-600">Sign in with your staff account to continue.</p>

          <div className="mt-8">
            <Suspense fallback={<FormSkeleton />}>
              <LoginGate searchParams={searchParams} />
            </Suspense>
          </div>

          <p className="mt-8 text-sm text-slate-500">
            Forgot your password or need an account? Contact your branch or Main Center administrator.
          </p>
        </div>
      </section>
    </main>
  );
}

function Logo() {
  return (
    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-linear-to-br from-sky-400 to-blue-600 text-lg font-bold text-white shadow-md shadow-sky-500/30">
      H
    </span>
  );
}

async function LoginGate({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  // Already signed in: skip the form.
  if (await getCurrentSession()) redirect("/dashboard");

  const { next, activated } = await searchParams;
  return (
    <LoginForm
      next={typeof next === "string" ? next : undefined}
      notice={activated === "1" ? "Your password is set. Sign in with your username and new password." : undefined}
    />
  );
}

function FormSkeleton() {
  return (
    <div className="animate-pulse space-y-5" aria-hidden="true">
      <div className="h-4 w-32 rounded bg-slate-200" />
      <div className="h-11 rounded-xl bg-sky-50" />
      <div className="h-4 w-20 rounded bg-slate-200" />
      <div className="h-11 rounded-xl bg-sky-50" />
      <div className="h-11 rounded-xl bg-sky-700/30" />
    </div>
  );
}
