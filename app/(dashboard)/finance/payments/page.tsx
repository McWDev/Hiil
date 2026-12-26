import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { Receipt } from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { isIsoDay, isoDayIn } from "@/src/modules/attendance/rules";
import { listFinanceBranches, listPayments } from "@/src/modules/finance/queries";
import { PAYMENT_METHOD_LABEL, financeScope, fmtMoney, isPaymentMethod } from "@/src/modules/finance/rules";
import { institution } from "@/src/shared/config";
import { inputClass } from "@/src/shared/ui/form";
import { PaymentBadge, fmtDate } from "../_components/status";

export const metadata: Metadata = { title: "Payments · HAMS" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default function PaymentsPage({ searchParams }: PageProps<"/finance/payments">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <Payments searchParams={searchParams} />
    </Suspense>
  );
}

async function Payments({ searchParams }: { searchParams: PageProps<"/finance/payments">["searchParams"] }) {
  const access = await requireAccess();
  const scope = financeScope(access);
  if (scope !== "all" && scope.length === 0) forbidden();
  const sp = await searchParams;
  const today = isoDayIn(institution.timeZone);
  const to = isIsoDay(one(sp.to)) ? one(sp.to) : today;
  const from = isIsoDay(one(sp.from)) && one(sp.from) <= to ? one(sp.from) : `${to.slice(0, 8)}01`;
  const branchList = await listFinanceBranches(access);
  const branchId = branchList.some((b) => b.id === one(sp.branch)) ? one(sp.branch) : undefined;
  const { rows, postedCents, count } = await listPayments(access, { branchId, from, to });
  const cur = institution.currency;
  const showBranch = branchList.length > 1;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 p-4">
        <form className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="p-from" className="mb-1.5 block text-xs font-medium text-slate-600">From</label>
            <input id="p-from" type="date" name="from" defaultValue={from} max={today} className={`${inputClass} w-auto`} />
          </div>
          <div>
            <label htmlFor="p-to" className="mb-1.5 block text-xs font-medium text-slate-600">To</label>
            <input id="p-to" type="date" name="to" defaultValue={to} max={today} className={`${inputClass} w-auto`} />
          </div>
          {showBranch && (
            <div>
              <label htmlFor="p-branch" className="mb-1.5 block text-xs font-medium text-slate-600">Branch</label>
              <select id="p-branch" name="branch" defaultValue={branchId ?? ""} className={`${inputClass} w-auto`}>
                <option value="">All branches</option>
                {branchList.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                ))}
              </select>
            </div>
          )}
          <button type="submit" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Show</button>
        </form>
        <p className="text-sm text-slate-600">
          Collected <span className="font-semibold text-slate-900">{fmtMoney(postedCents, cur)}</span> in {count} payment{count === 1 ? "" : "s"}
        </p>
      </div>
      {rows.length === 0 ? (
        <div className="px-5 py-14 text-center text-sm text-slate-600">
          <Receipt aria-hidden className="mx-auto mb-2 h-6 w-6 text-slate-400" />
          No payments in this period.
        </div>
      ) : (
        <div className="overflow-x-auto p-2 sm:p-3">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-medium">Receipt</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Date</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Student</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Method</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((p) => (
                <tr key={p.id} className="hover:bg-sky-50/40">
                  <td className="px-3 py-2.5">
                    <Link href={`/finance/receipts/${p.id}`} className="font-mono font-medium text-sky-800 underline-offset-2 hover:underline">{p.receiptNumber}</Link>
                    {showBranch && <span className="block text-xs text-slate-500">{p.branchName}</span>}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">{fmtDate(p.receivedAt)}</td>
                  <td className="px-3 py-2.5">
                    <Link href={`/finance/students/${p.studentId}`} className="text-slate-900 hover:text-sky-800">{p.fullName}</Link>
                    <span className="block font-mono text-xs text-slate-500">{p.studentNumber}</span>
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">
                    {isPaymentMethod(p.method) ? PAYMENT_METHOD_LABEL[p.method] : p.method}
                    {p.receivedByName && <span className="block text-xs text-slate-500">by {p.receivedByName}</span>}
                  </td>
                  <td className="px-3 py-2.5"><PaymentBadge status={p.status} /></td>
                  <td className={`px-3 py-2.5 text-right font-medium tabular-nums ${p.status === "POSTED" ? "text-slate-900" : "text-slate-400 line-through"}`}>{fmtMoney(p.amountCents, p.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
