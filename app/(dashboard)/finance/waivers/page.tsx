import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { BadgePercent } from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { listWaivers } from "@/src/modules/finance/queries";
import { financeScope, fmtMoney, toCents } from "@/src/modules/finance/rules";
import { waiverStatuses, type WaiverStatus } from "@/src/shared/db/schema";
import { institution } from "@/src/shared/config";
import { DecisionForm } from "@/src/shared/ui/decision-form";
import { inputClass } from "@/src/shared/ui/form";
import { decideWaiverAction } from "../actions";
import { WaiverBadge, fmtDate } from "../_components/status";

export const metadata: Metadata = { title: "Fee waivers · HAMS" };

const STATUS_LABEL: Record<WaiverStatus, string> = { PENDING: "Waiting for approval", APPROVED: "Approved", REJECTED: "Rejected", CANCELLED: "Withdrawn" };

export default function WaiversPage({ searchParams }: PageProps<"/finance/waivers">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <Waivers searchParams={searchParams} />
    </Suspense>
  );
}

async function Waivers({ searchParams }: { searchParams: PageProps<"/finance/waivers">["searchParams"] }) {
  const access = await requireAccess();
  const scope = financeScope(access);
  if (scope !== "all" && scope.length === 0) forbidden();
  const sp = await searchParams;
  const raw = typeof sp.status === "string" ? sp.status : "PENDING";
  const status = raw === "all" ? undefined : (waiverStatuses as readonly string[]).includes(raw) ? (raw as WaiverStatus) : "PENDING";
  const rows = await listWaivers(access, { status });
  const cur = institution.currency;
  const showBranch = new Set(rows.map((r) => r.branch.id)).size > 1;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white">
      <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
        <div>
          <label htmlFor="wv-status" className="mb-1.5 block text-xs font-medium text-slate-600">Show</label>
          <select id="wv-status" name="status" defaultValue={status ?? "all"} className={`${inputClass} w-auto`}>
            {waiverStatuses.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
            <option value="all">All waivers</option>
          </select>
        </div>
        <button type="submit" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Show</button>
        <p className="w-full text-xs text-slate-500">A waiver is requested from the student&apos;s statement. It needs approval by someone other than the person who asked.</p>
      </form>
      {rows.length === 0 ? (
        <div className="px-5 py-14 text-center text-sm text-slate-600">
          <BadgePercent aria-hidden className="mx-auto mb-2 h-6 w-6 text-slate-400" />
          {status === "PENDING" ? "No waivers are waiting for approval." : "No waivers to show."}
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((r) => (
            <li key={r.w.id} className="px-5 py-4 sm:px-6">
              <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
                <div>
                  <Link href={`/finance/students/${r.studentId}`} className="font-medium text-sky-800 underline-offset-2 hover:underline">{r.fullName}</Link>{" "}
                  <span className="font-mono text-xs text-slate-500">{r.studentNumber}</span>
                  <p className="text-slate-700">
                    {r.description} <span className="text-slate-500">(charge {fmtMoney(toCents(r.chargeAmount), cur)})</span>
                  </p>
                  <p className="mt-1 text-slate-700">&ldquo;{r.w.reason}&rdquo;</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {showBranch && `${r.branch.name} · `}asked by {r.requestedByName ?? "unknown"} on {fmtDate(r.w.requestedAt)}
                    {r.w.decisionNote && ` · note: ${r.w.decisionNote}`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-semibold tabular-nums text-slate-900">{fmtMoney(r.amountCents, cur)}</p>
                  <WaiverBadge status={r.w.status} />
                </div>
              </div>
              {r.canDecide && (
                <div className="mt-3">
                  <DecisionForm
                    submit={decideWaiverAction.bind(null, r.w.id)}
                    group={`waiver-${r.w.id}`}
                    actions={[
                      { action: "approve", label: "Approve waiver", explain: "The amount is taken off what the student owes.", reasonRequired: false },
                      { action: "reject", label: "Reject waiver", explain: "Nothing changes on the charge.", reasonRequired: true },
                    ]}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
