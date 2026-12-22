import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/src/shared/auth/dal";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Sign in · HAMS",
};

/**
 * Static shell (prerendered) + a request-time gate behind <Suspense>.
 * With Cache Components, anything reading cookies/searchParams must stream.
 */
export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-linear-to-b from-sky-100 via-sky-50 to-white px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-red-600 text-lg font-bold text-white shadow-md shadow-red-600/30 ring-4 ring-sky-200">
            H
          </div>
          <h1 className="text-2xl font-semibold text-slate-900">Hiil Aid Management System</h1>
          <p className="mt-1 text-sm text-slate-600">Sign in with your staff account</p>
        </div>

        <div className="rounded-2xl border border-sky-100 border-t-4 border-t-red-600 bg-white p-6 shadow-md shadow-sky-900/5 sm:p-8">
          <Suspense fallback={<FormSkeleton />}>
            <LoginGate searchParams={searchParams} />
          </Suspense>
        </div>

        <p className="mt-6 text-center text-xs text-slate-500">
          Accounts are issued by your branch or Main Center administrator.
          <br />
          Forgot your password? Contact your administrator.
        </p>
      </div>
    </main>
  );
}

async function LoginGate({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  // Already signed in: skip the form.
  if (await getCurrentSession()) redirect("/dashboard");

  const { next } = await searchParams;
  return <LoginForm next={typeof next === "string" ? next : undefined} />;
}

function FormSkeleton() {
  return (
    <div className="animate-pulse space-y-5" aria-hidden="true">
      <div className="h-4 w-32 rounded bg-slate-200" />
      <div className="h-11 rounded-lg bg-sky-50" />
      <div className="h-4 w-20 rounded bg-slate-200" />
      <div className="h-11 rounded-lg bg-sky-50" />
      <div className="h-10 rounded-lg bg-sky-700/30" />
    </div>
  );
}
