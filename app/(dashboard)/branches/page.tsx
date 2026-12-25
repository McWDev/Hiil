import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Building2, CircleCheck, Plus, Search } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { canEverywhere } from "@/src/modules/identity/rbac/policy";
import { countBranchesByStatus, listBranches } from "@/src/modules/branches/queries";
import { BRANCH_STATUS_LABEL } from "@/src/modules/branches/lifecycle";
import { branchStatuses, type BranchStatus } from "@/src/shared/db/schema";
import { inputClass, primaryButton } from "@/src/shared/ui/form";
import { BranchStatusBadge } from "./_components/branch-status-badge";

export const metadata: Metadata = { title: "Branches · HAMS" };

export default function BranchesPage({ searchParams }: PageProps<"/branches">) {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
            <Building2 aria-hidden className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Branches</h1>
            <p className="text-sm text-slate-600">Create, open and suspend the institution’s branches.</p>
          </div>
        </div>
        <Suspense fallback={null}>
          <NewButton />
        </Suspense>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
        <BranchList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function NewButton() {
  const access = await requirePermission("branches.view");
  if (!canEverywhere(access, "branches.create")) return null;
  return (
    <Link href="/branches/new" className={primaryButton}>
      <Plus aria-hidden className="h-4 w-4" /> New branch
    </Link>
  );
}

const fmtDate = (d: Date | string | null) =>
  d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—";

async function BranchList({ searchParams }: { searchParams: PageProps<"/branches">["searchParams"] }) {
  const access = await requirePermission("branches.view");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const status = (branchStatuses as readonly string[]).includes(String(sp.status)) ? (sp.status as BranchStatus) : undefined;
  const [rows, counts] = await Promise.all([listBranches(access, { status, q }), countBranchesByStatus(access)]);
  const total = Object.values(counts).reduce((s, n) => s + (n ?? 0), 0);
  const approver = canEverywhere(access, "branches.approve");
  const waiting = (counts.PENDING_APPROVAL ?? 0) + (counts.APPROVED ?? 0);
  const href = (s?: BranchStatus) => {
    const p = new URLSearchParams();
    if (s) p.set("status", s);
    if (q) p.set("q", q);
    const str = p.toString();
    return str ? `/branches?${str}` : "/branches";
  };
  const deleted = typeof sp.deleted === "string" ? sp.deleted.slice(0, 40) : "";

  return (
    <>
      {deleted && (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CircleCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          Branch <span className="font-mono font-semibold">{deleted}</span> was deleted.
        </p>
      )}
      {approver && waiting > 0 && !status && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {counts.PENDING_APPROVAL ? `${counts.PENDING_APPROVAL} branch request${counts.PENDING_APPROVAL === 1 ? "" : "s"} waiting for your decision` : ""}
          {counts.PENDING_APPROVAL && counts.APPROVED ? " · " : ""}
          {counts.APPROVED ? `${counts.APPROVED} approved branch${counts.APPROVED === 1 ? "" : "es"} not yet activated` : ""}
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white">
        <nav aria-label="Filter by status" className="flex gap-1 overflow-x-auto border-b border-slate-100 px-3 pt-3">
          {[undefined, ...branchStatuses].map((s) => {
            const on = s === status;
            const n = s ? (counts[s] ?? 0) : total;
            if (s && n === 0 && !on) return null;
            return (
              <Link
                key={s ?? "all"}
                href={href(s)}
                aria-current={on ? "page" : undefined}
                className={`-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap ${on ? "border-sky-600 font-medium text-sky-900" : "border-transparent text-slate-600 hover:text-slate-900"}`}
              >
                {s ? BRANCH_STATUS_LABEL[s] : "All"} <span className="text-slate-400">{n}</span>
              </Link>
            );
          })}
        </nav>
        <form role="search" className="flex gap-3 border-b border-slate-100 p-4">
          {status && <input type="hidden" name="status" value={status} />}
          <label htmlFor="q" className="sr-only">Search branches</label>
          <div className="relative flex-1">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input id="q" name="q" type="search" defaultValue={q} placeholder="Search by name, code or location" className={`${inputClass} pl-9`} />
          </div>
          <button type="submit" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Search</button>
        </form>

        {rows.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <p className="text-sm text-slate-600">{total === 0 ? "No branches yet." : "No branches match."}</p>
            {total === 0 && canEverywhere(access, "branches.create") && (
              <Link href="/branches/new" className="mt-3 inline-block text-sm font-medium text-sky-800 underline">Create the first branch</Link>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 text-xs tracking-wide text-slate-500 uppercase">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Branch</th>
                  <th scope="col" className="px-5 py-3 font-medium">Status</th>
                  <th scope="col" className="px-5 py-3 font-medium">Location</th>
                  <th scope="col" className="px-5 py-3 font-medium">Requested start</th>
                  <th scope="col" className="px-5 py-3 font-medium">Submitted</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">Users</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((b) => (
                  <tr key={b.id} className="hover:bg-sky-50/40">
                    <td className="px-5 py-3">
                      <Link href={`/branches/${b.id}`} className="font-medium text-slate-900 hover:text-sky-800">{b.name}</Link>
                      <span className="block font-mono text-xs text-slate-500">{b.code}</span>
                    </td>
                    <td className="px-5 py-3">
                      <BranchStatusBadge status={b.status} />
                      {b.pendingChange && (
                        <span className="mt-1 block w-fit rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700">Change requested</span>
                      )}
                    </td>
                    <td className="max-w-64 truncate px-5 py-3 text-slate-700">{b.address ?? "—"}</td>
                    <td className="px-5 py-3 text-slate-700">{fmtDate(b.requestedStartDate)}</td>
                    <td className="px-5 py-3 text-slate-600">
                      {fmtDate(b.submittedAt)}
                      {b.submittedByName && <span className="block text-xs text-slate-500">by {b.submittedByName}</span>}
                    </td>
                    <td className="px-5 py-3 text-right text-slate-700 tabular-nums">{b.people}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
