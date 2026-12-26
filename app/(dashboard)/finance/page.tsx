import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { Search, Wallet } from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { listFinanceBranches, listOutstanding, searchFinanceStudents } from "@/src/modules/finance/queries";
import { financeScope, fmtMoney } from "@/src/modules/finance/rules";
import { institution } from "@/src/shared/config";
import { inputClass } from "@/src/shared/ui/form";
import { fmtDay } from "@/app/(dashboard)/academics/_components/fields";

export const metadata: Metadata = { title: "Finance · HAMS" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default function FinancePage({ searchParams }: PageProps<"/finance">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <Balances searchParams={searchParams} />
    </Suspense>
  );
}

async function Balances({ searchParams }: { searchParams: PageProps<"/finance">["searchParams"] }) {
  const access = await requireAccess();
  const scope = financeScope(access);
  if (scope !== "all" && scope.length === 0) forbidden();
  const sp = await searchParams;
  const q = one(sp.q).slice(0, 100);
  const branchList = await listFinanceBranches(access);
  const branchId = branchList.some((b) => b.id === one(sp.branch)) ? one(sp.branch) : undefined;
  const [found, owing] = await Promise.all([q.trim().length >= 2 ? searchFinanceStudents(access, q) : Promise.resolve([]), listOutstanding(access, { branchId })]);
  const total = owing.reduce((t, r) => t + r.balanceCents, 0);
  const cur = institution.currency;
  const showBranch = branchList.length > 1;

  return (
    <div className="space-y-6">
      <section aria-labelledby="find-student" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 id="find-student" className="font-semibold text-slate-900">Find a student</h2>
        <p className="mb-3 mt-1 text-sm text-slate-600">Open a student&apos;s statement to see their charges, take a payment or print a receipt.</p>
        <form className="flex flex-wrap items-end gap-2">
          <div className="min-w-64 flex-1">
            <label htmlFor="fin-q" className="sr-only">Name or Student ID</label>
            <input id="fin-q" name="q" defaultValue={q} placeholder="Name or Student ID" className={inputClass} />
          </div>
          <button type="submit" className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <Search aria-hidden className="h-4 w-4" /> Search
          </button>
        </form>
        {q.trim().length >= 2 && (
          found.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">No student matches “{q}”.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
              {found.map((s) => (
                <li key={s.id}>
                  <Link href={`/finance/students/${s.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-sky-50/60">
                    <span>
                      <span className="font-medium text-sky-800">{s.fullName}</span> <span className="font-mono text-xs text-slate-500">{s.studentNumber}</span>
                    </span>
                    <span className="text-xs text-slate-500">{s.branchName}{s.status !== "ACTIVE" ? ` · ${s.status.toLowerCase()}` : ""}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 p-4">
          <div>
            <h2 className="font-semibold text-slate-900">Outstanding balances</h2>
            <p className="text-sm text-slate-600">
              {owing.length} student{owing.length === 1 ? "" : "s"} owe <span className="font-semibold text-slate-900">{fmtMoney(total, cur)}</span>
              {owing.length === 300 ? " (first 300 shown)" : ""}.
            </p>
          </div>
          {showBranch && (
            <form className="flex items-end gap-2">
              <div>
                <label htmlFor="fin-branch" className="mb-1.5 block text-xs font-medium text-slate-600">Branch</label>
                <select id="fin-branch" name="branch" defaultValue={branchId ?? ""} className={`${inputClass} w-auto`}>
                  <option value="">All branches</option>
                  {branchList.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                  ))}
                </select>
              </div>
              <button type="submit" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Show</button>
            </form>
          )}
        </div>
        {owing.length === 0 ? (
          <div className="px-5 py-14 text-center text-sm text-slate-600">
            <Wallet aria-hidden className="mx-auto mb-2 h-6 w-6 text-slate-400" />
            Nobody owes anything.
          </div>
        ) : (
          <div className="overflow-x-auto p-2 sm:p-3">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th scope="col" className="px-3 py-2.5 font-medium">Student</th>
                  {showBranch && <th scope="col" className="px-3 py-2.5 font-medium">Branch</th>}
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Open charges</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Oldest due</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {owing.map((r) => (
                  <tr key={`${r.studentId}-${r.branchName}`} className="hover:bg-sky-50/40">
                    <td className="px-3 py-2.5">
                      <Link href={`/finance/students/${r.studentId}`} className="font-medium text-sky-800 underline-offset-2 hover:underline">{r.fullName}</Link>
                      <span className="block font-mono text-xs text-slate-500">{r.studentNumber}</span>
                    </td>
                    {showBranch && <td className="px-3 py-2.5 text-slate-700">{r.branchName}</td>}
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{r.charges}</td>
                    <td className="px-3 py-2.5 text-slate-700">{r.oldestDue ? fmtDay(r.oldestDue) : "—"}</td>
                    <td className="px-3 py-2.5 text-right font-medium tabular-nums text-slate-900">{fmtMoney(r.balanceCents, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
