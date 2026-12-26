import Link from "next/link";
import { ArrowRight, Wallet } from "lucide-react";
import type { Access } from "@/src/modules/identity/rbac/policy";
import { studentBalance } from "@/src/modules/finance/queries";
import { fmtMoney } from "@/src/modules/finance/rules";

/** The student's fee balance, with a link to the full statement. Hidden without finance access. */
export async function StudentFees({ access, studentId, branchId }: { access: Access; studentId: string; branchId: string }) {
  const b = await studentBalance(access, studentId, branchId);
  if (!b) return null;
  return (
    <section aria-labelledby="fees-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="fees-heading" className="flex items-center gap-2 font-semibold text-slate-900">
          <Wallet aria-hidden className="h-4 w-4 text-emerald-700" /> Fees
        </h2>
        <Link href={`/finance/students/${studentId}`} className="inline-flex items-center gap-1 text-sm font-medium text-sky-800 hover:underline">
          Statement <ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
      </div>
      {b.charges === 0 ? (
        <p className="mt-3 text-sm text-slate-600">No fees charged yet.</p>
      ) : (
        <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
          <div className="rounded-xl bg-slate-50 px-3 py-2.5">
            <dt className="text-xs text-slate-500">Charged</dt>
            <dd className="font-semibold tabular-nums text-slate-900">{fmtMoney(b.charged, b.currency)}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 px-3 py-2.5">
            <dt className="text-xs text-slate-500">Paid</dt>
            <dd className="font-semibold tabular-nums text-slate-900">{fmtMoney(b.paid, b.currency)}</dd>
          </div>
          <div className={`rounded-xl px-3 py-2.5 ${b.balance > 0 ? "bg-amber-50" : "bg-emerald-50"}`}>
            <dt className="text-xs text-slate-500">Balance</dt>
            <dd className={`font-semibold tabular-nums ${b.balance > 0 ? "text-amber-800" : "text-emerald-800"}`}>{fmtMoney(b.balance, b.currency)}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}
