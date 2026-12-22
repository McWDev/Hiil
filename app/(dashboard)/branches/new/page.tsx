import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, Building2 } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { canEverywhere } from "@/src/modules/identity/rbac/policy";
import { createBranchAction } from "../actions";
import { BranchForm } from "../_components/branch-form";

export const metadata: Metadata = { title: "New branch · HAMS" };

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
            <h1 className="text-xl font-semibold text-slate-900">New branch</h1>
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
  const access = await requirePermission("branches.create");
  const direct = canEverywhere(access, "branches.approve");
  return (
    <>
      <p className="mb-5 text-sm text-slate-600">
        {direct
          ? "The branch is created as active and can start working straight away."
          : "Main Center will review the request before the branch can operate."}
      </p>
      <BranchForm mode="new" direct={direct} action={createBranchAction} />
    </>
  );
}
