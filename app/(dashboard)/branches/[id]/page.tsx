import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Building2, CircleCheck, GraduationCap, Info, Pencil, UsersRound } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { can } from "@/src/modules/identity/rbac/policy";
import { getBranchDetail } from "@/src/modules/branches/queries";
import { TRANSITIONS } from "@/src/modules/branches/lifecycle";
import type { BranchStatus } from "@/src/shared/db/schema";
import { transitionBranchAction, updateBranchAction } from "../actions";
import { BranchForm } from "../_components/branch-form";
import { BranchStatusBadge } from "../_components/branch-status-badge";
import { DecisionForm } from "../_components/decision-form";

export const metadata: Metadata = { title: "Branch · HAMS" };

export default function BranchPage({ params, searchParams }: PageProps<"/branches/[id]">) {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <Link href="/branches" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-sky-800">
        <ArrowLeft aria-hidden className="h-4 w-4" /> All branches
      </Link>
      <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-2xl bg-white" />}>
        <BranchView params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const fmt = (d: Date | string | null, withTime = true) =>
  d
    ? new Date(d).toLocaleString("en-GB", withTime ? { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" } : { dateStyle: "medium", timeZone: "UTC" }) +
      (withTime ? " UTC" : "")
    : "—";

/** What the status means for the people looking at it. */
const STATUS_HELP: Record<BranchStatus, string> = {
  PENDING_APPROVAL: "Waiting for a Main Center decision. The branch cannot operate yet.",
  APPROVED: "Approved by Main Center. Assign the branch's staff in Settings → Users, then activate it.",
  ACTIVE: "The branch is operating. Its assigned staff can work in it.",
  SUSPENDED: "Suspended. Its people can view records but cannot create or change them.",
  REJECTED: "The request was rejected. The code cannot be reused.",
  ARCHIVED: "Closed for good. History is kept; the code can never be reused.",
};

async function BranchView({
  params,
  searchParams,
}: {
  params: PageProps<"/branches/[id]">["params"];
  searchParams: PageProps<"/branches/[id]">["searchParams"];
}) {
  const access = await requirePermission("branches.view");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const detail = await getBranchDetail(access, id);
  if (!detail) notFound();
  const { branch: b, counts } = detail;

  return (
    <>
      {sp.created === "1" && (b.status === "PENDING_APPROVAL" || b.status === "ACTIVE") && (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CircleCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          {b.status === "ACTIVE" ? "Branch created. It is active and ready to use." : "Request sent. Main Center will review it."}
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
              <Building2 aria-hidden className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-xl font-semibold text-slate-900">{b.name}</h1>
              <p className="font-mono text-sm text-slate-500">{b.code}</p>
            </div>
          </div>
          <BranchStatusBadge status={b.status} />
        </div>
        <p className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
          <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
          {STATUS_HELP[b.status]}
        </p>

        <dl className="mt-5 grid gap-x-6 gap-y-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Item label="Location" value={b.address} />
          <Item label="Phone" value={b.phone} />
          <Item label="Email" value={b.email} />
          <Item label="Requested start" value={fmt(b.requestedStartDate, false)} />
          <Item label="Submitted" value={`${fmt(b.submittedAt)}${b.submittedByName ? ` by ${b.submittedByName}` : ""}`} />
          {b.decidedAt && (
            <Item
              label={b.status === "REJECTED" ? "Rejected" : "Decision"}
              value={`${fmt(b.decidedAt)}${b.decidedByName ? ` by ${b.decidedByName}` : ""}`}
            />
          )}
          {b.decisionReason && <Item label="Decision reason" value={b.decisionReason} />}
          {b.activatedAt && <Item label="Activated" value={fmt(b.activatedAt)} />}
        </dl>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section aria-labelledby="people-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="people-heading" className="font-semibold text-slate-900">In this branch</h2>
          <ul className="mt-4 space-y-3 text-sm">
            <Count icon={UsersRound} label="User accounts" n={counts.people} />
            <Count icon={GraduationCap} label="Active students" n={counts.activeStudents} />
            <Count icon={UsersRound} label="Staff records" n={counts.activeStaff} />
          </ul>
          {can(access, "users.view", b.id) || can(access, "users.view") ? (
            <Link href="/settings/users" className="mt-4 inline-block text-sm font-medium text-sky-800 underline">Manage users</Link>
          ) : null}
        </section>

        {detail.actions.length > 0 && (
          <section aria-labelledby="decision-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-2">
            <h2 id="decision-heading" className="font-semibold text-slate-900">
              {b.status === "PENDING_APPROVAL" ? "Main Center decision" : "Branch status"}
            </h2>
            <p className="mt-0.5 mb-4 text-sm text-slate-500">Every decision is recorded with your name, the time and the reason.</p>
            <DecisionForm
              submit={transitionBranchAction.bind(null, b.id)}
              actions={detail.actions.map((a) => ({
                action: a,
                label: TRANSITIONS[a].label,
                explain: TRANSITIONS[a].explain,
                reasonRequired: TRANSITIONS[a].reasonRequired,
              }))}
            />
          </section>
        )}
      </div>

      {detail.canEdit && (
        <details className="group rounded-2xl border border-slate-200 bg-white">
          <summary className="flex cursor-pointer items-center gap-2 px-5 py-4 font-semibold text-slate-900 sm:px-6">
            <Pencil aria-hidden className="h-4 w-4 text-sky-600" /> Edit details
          </summary>
          <div className="border-t border-slate-100 p-5 sm:p-6">
            <BranchForm
              mode="edit"
              action={updateBranchAction.bind(null, b.id)}
              values={{ name: b.name, address: b.address, phone: b.phone, email: b.email, requestedStartDate: b.requestedStartDate }}
            />
          </div>
        </details>
      )}

      <section aria-labelledby="history-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 id="history-heading" className="font-semibold text-slate-900">History</h2>
        {detail.history.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No events yet.</p>
        ) : (
          <ol className="mt-3 divide-y divide-slate-100">
            {detail.history.map((h) => {
              const reason = (h.metadata as { reason?: string } | null)?.reason;
              return (
                <li key={h.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-sm">
                  <span className="text-slate-800">
                    {EVENT_LABELS[h.action] ?? h.action}
                    {h.actorName && <span className="text-slate-500"> · by {h.actorName}</span>}
                    {reason && <span className="block text-xs text-slate-500">Reason: {reason}</span>}
                  </span>
                  <time dateTime={h.occurredAt.toISOString()} className="text-xs text-slate-500">{fmt(h.occurredAt)}</time>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </>
  );
}

const EVENT_LABELS: Record<string, string> = {
  "branch.created": "Branch created",
  "branch.submitted": "Request sent for approval",
  "branch.updated": "Details changed",
  "branch.approved": "Approved",
  "branch.rejected": "Rejected",
  "branch.activated": "Activated",
  "branch.suspended": "Suspended",
  "branch.reactivated": "Reactivated",
  "branch.archived": "Archived",
};

function Item({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-slate-500">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line text-slate-900">{value || "—"}</dd>
    </div>
  );
}

function Count({ icon: Icon, label, n }: { icon: typeof UsersRound; label: string; n: number }) {
  return (
    <li className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-2 text-slate-600">
        <Icon aria-hidden className="h-4 w-4 text-slate-400" /> {label}
      </span>
      <span className="font-medium text-slate-900 tabular-nums">{n}</span>
    </li>
  );
}
