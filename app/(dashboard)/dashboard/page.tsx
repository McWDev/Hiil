import type { Metadata } from "next";
import { Suspense } from "react";
import { requireSession } from "@/src/shared/auth/dal";

export const metadata: Metadata = {
  title: "Dashboard · HAMS",
};

// Placeholder: the full dashboard shell, logout and route protection arrive in step 6.
export default function DashboardPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <Suspense fallback={<div className="h-16 animate-pulse rounded-lg bg-slate-100" />}>
        <Welcome />
      </Suspense>
    </main>
  );
}

async function Welcome() {
  const { user } = await requireSession();
  return (
    <>
      <h1 className="text-2xl font-semibold text-slate-900">Welcome, {user.fullName}</h1>
      <p className="mt-2 text-slate-600">
        Signed in as <span className="font-mono">{user.username}</span>
        {user.isMainCenter ? " · Main Center" : ""}
      </p>
    </>
  );
}
