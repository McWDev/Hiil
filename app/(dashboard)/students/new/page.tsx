import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, Info, UserPlus } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { listRegistrationBranches, peekNextStudentNumber } from "@/src/modules/students/queries";
import { registerStudentAction } from "../actions";
import { StudentForm } from "../_components/student-form";

export const metadata: Metadata = { title: "Register student · HAMS" };

export default function NewStudentPage() {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div>
        <Link href="/students" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-sky-800">
          <ArrowLeft aria-hidden className="h-4 w-4" /> All students
        </Link>
        <div className="mt-4 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
            <UserPlus aria-hidden className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Register student</h1>
            <p className="text-sm text-slate-600">The Student ID is filled in automatically and is unique across the institution.</p>
          </div>
        </div>
      </div>
      <section className="max-w-4xl rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <Suspense fallback={<div className="h-[36rem] animate-pulse rounded-xl bg-slate-50" />}>
          <Gate />
        </Suspense>
      </section>
    </main>
  );
}

async function Gate() {
  const access = await requirePermission("students.create");
  const [branches, nextNumber] = await Promise.all([listRegistrationBranches(access), peekNextStudentNumber()]);
  if (branches.length === 0) {
    return (
      <p className="flex items-start gap-2 text-sm text-slate-700">
        <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
        Students can only be registered in an active branch. None of your branches is active right now.
      </p>
    );
  }
  return (
    <StudentForm
      mode="new"
      action={registerStudentAction}
      nextNumber={nextNumber}
      branches={branches.map(({ id, code, name }) => ({ id, code, name }))}
    />
  );
}
