import type { Metadata } from "next";
import { Suspense } from "react";
import { requireSession } from "@/src/shared/auth/dal";

export const metadata: Metadata = {
  title: "Dashboard · HAMS",
};

// Modules from docs/IMPLEMENTATION_ROADMAP.md, shown as upcoming until each phase ships.
const MODULES = [
  { name: "Branches", desc: "Applications, approval and activation", phase: 3 },
  { name: "Students", desc: "Admissions, profiles and enrollment", phase: 4 },
  { name: "Academics", desc: "Years, terms, classes and subjects", phase: 4 },
  { name: "Attendance", desc: "Lesson sessions and summaries", phase: 5 },
  { name: "Examinations", desc: "Marks, grading and publication", phase: 5 },
  { name: "Finance", desc: "Fees, payments and receipts", phase: 6 },
  { name: "HRM", desc: "Staff, leave and payroll", phase: 7 },
  { name: "Transfers", desc: "Cross-branch student transfers", phase: 8 },
];

export default function DashboardPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <Suspense fallback={<div className="h-20 animate-pulse rounded-2xl bg-white" />}>
        <Welcome />
      </Suspense>

      <h2 className="mt-10 mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">Modules</h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {MODULES.map((m) => (
          <li key={m.name} className="rounded-xl border border-sky-100 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-semibold text-slate-900">{m.name}</h3>
              <span className="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800">
                Phase {m.phase}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-600">{m.desc}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}

async function Welcome() {
  const { user, expiresAt } = await requireSession();
  return (
    <section className="rounded-2xl border border-sky-100 bg-white p-6 shadow-sm">
      <h1 className="text-2xl font-semibold text-slate-900">Welcome, {user.fullName}</h1>
      <p className="mt-1 text-slate-600">
        {user.isMainCenter ? "Main Center" : "Branch"} account ·{" "}
        <span className="font-mono text-sm">{user.username}</span>
      </p>
      <p className="mt-3 text-xs text-slate-500">
        Session active until{" "}
        {expiresAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC
        (extends while you are active).
      </p>
    </section>
  );
}
