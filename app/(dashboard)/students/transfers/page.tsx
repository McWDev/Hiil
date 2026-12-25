import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, ArrowRightLeft, Inbox } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { can } from "@/src/modules/identity/rbac/policy";
import { TRANSFER_STATUS_LABEL, canApproveTransfers, listTransfers, TRANSFER_PAGE } from "@/src/modules/students/transfers";
import { transferStatuses, type TransferStatus } from "@/src/shared/db/schema";
import { inputClass } from "@/src/shared/ui/form";

export const metadata: Metadata = { title: "Transfers · HAMS" };

const TONE: Record<TransferStatus, string> = {
  PENDING: "bg-sky-50 text-sky-800 ring-sky-200",
  APPROVED: "bg-sky-50 text-sky-800 ring-sky-200",
  COMPLETED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  REJECTED: "bg-amber-50 text-amber-800 ring-amber-200",
  CANCELLED: "bg-slate-100 text-slate-700 ring-slate-200",
};
const SHOWN: TransferStatus[] = ["PENDING", "COMPLETED", "REJECTED", "CANCELLED"];
const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default function TransfersPage({ searchParams }: PageProps<"/students/transfers">) {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <Link href="/students" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-sky-800">
        <ArrowLeft aria-hidden className="h-4 w-4" /> All students
      </Link>
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
          <ArrowRightLeft aria-hidden className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Transfers</h1>
          <p className="text-sm text-slate-600">Students moving between branches. Main Center decides every request.</p>
        </div>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
        <TransferList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function TransferList({ searchParams }: { searchParams: PageProps<"/students/transfers">["searchParams"] }) {
  const access = await requirePermission("transfers.view");
  const sp = await searchParams;
  const status = transferStatuses.find((s) => s === sp.status);
  const rows = await listTransfers(access, { status });
  const decider = canApproveTransfers(access);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white">
      <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
        <div>
          <label htmlFor="t-status" className="mb-1.5 block text-xs font-medium text-slate-600">Status</label>
          <select id="t-status" name="status" defaultValue={status ?? ""} className={`${inputClass} w-auto`}>
            <option value="">All</option>
            {SHOWN.map((s) => (
              <option key={s} value={s}>{TRANSFER_STATUS_LABEL[s]}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Show</button>
      </form>

      {rows.length === 0 ? (
        <div className="px-5 py-14 text-center text-sm text-slate-600">
          <Inbox aria-hidden className="mx-auto mb-2 h-6 w-6 text-slate-400" />
          No transfers {status ? "with this status" : "yet"}.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">Student</th>
                <th scope="col" className="px-5 py-3 font-medium">From → to</th>
                <th scope="col" className="px-5 py-3 font-medium">Reason</th>
                <th scope="col" className="px-5 py-3 font-medium">Requested</th>
                <th scope="col" className="px-5 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((t) => {
                const open = can(access, "students.view", t.studentBranchId);
                return (
                  <tr key={t.id} className="align-top">
                    <td className="px-5 py-3">
                      {open ? (
                        <Link href={`/students/${t.studentId}`} className="font-medium text-sky-800 hover:underline">{t.studentName}</Link>
                      ) : (
                        <span className="font-medium text-slate-900">{t.studentName}</span>
                      )}
                      <span className="block font-mono text-xs text-slate-500">{t.studentNumber}</span>
                    </td>
                    <td className="px-5 py-3 text-slate-800">{t.fromBranchName} → {t.toBranchName}</td>
                    <td className="max-w-xs px-5 py-3 text-slate-700">{t.reason}</td>
                    <td className="px-5 py-3 text-slate-700">
                      {fmt(t.requestedAt)}
                      {t.requestedByName && <span className="block text-xs text-slate-500">by {t.requestedByName}</span>}
                    </td>
                    <td className="px-5 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${TONE[t.status]}`}>{TRANSFER_STATUS_LABEL[t.status]}</span>
                      {t.status === "PENDING" && decider && open && (
                        <Link href={`/students/${t.studentId}#transfer-heading`} className="mt-1 block text-xs font-medium text-sky-800 underline">Decide</Link>
                      )}
                      {t.decisionAt && t.status !== "PENDING" && (
                        <span className="mt-1 block text-xs text-slate-500">
                          {fmt(t.decisionAt)}{t.decisionByName ? ` · ${t.decisionByName}` : ""}
                          {t.decisionReason && t.decisionReason !== "Withdrawn" && <span className="block">{t.decisionReason}</span>}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {rows.length >= TRANSFER_PAGE && (
        <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">Showing the latest {TRANSFER_PAGE}. Filter by status to see others.</p>
      )}
    </section>
  );
}
