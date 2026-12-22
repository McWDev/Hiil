import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, Building2 } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { submitBranchAction } from "../actions";
import { BranchForm } from "../_components/branch-form";

export const metadata: Metadata = { title: "New branch application · HAMS" };

export default function NewBranchPage() {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div>
        <Link href="/branches" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-sky-800">
          <ArrowLeft aria-hidden className="h-4 w-4" /> All branches
        </Link>
        <div className="mt-4 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
            <Building2 aria-hidden className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">New branch application</h1>
            <p className="text-sm text-slate-600">The branch starts as pending. Main Center reviews and approves it before it can operate.</p>
          </div>
        </div>
      </div>
      <section className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-slate-50" />}>
          <Gate />
        </Suspense>
      </section>
    </main>
  );
}

async function Gate() {
  await requirePermission("branches.create");
  return <BranchForm mode="new" action={submitBranchAction} />;
}
