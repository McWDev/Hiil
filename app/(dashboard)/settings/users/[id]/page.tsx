import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Building, Building2, Info, ShieldCheck } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { DENIAL_MESSAGES } from "@/src/modules/identity/rbac/delegation";
import { getUserDetail, listAssignableBranches, listDelegableRoles } from "@/src/modules/identity/users/queries";
import { AccessForm } from "../_components/access-form";
import { LinkPanel } from "../_components/link-panel";
import { StatusBadge } from "../_components/status-badge";
import { StatusForm } from "../_components/status-form";

export const metadata: Metadata = { title: "User · HAMS" };

export default function UserPage({ params }: PageProps<"/settings/users/[id]">) {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <Link href="/settings/users" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-sky-800">
        <ArrowLeft aria-hidden className="h-4 w-4" /> All users
      </Link>
      <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-2xl bg-white" />}>
        <UserDetailView params={params} />
      </Suspense>
    </main>
  );
}

const fmt = (d: Date | null) =>
  d ? d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC" : "Never";

async function UserDetailView({ params }: { params: PageProps<"/settings/users/[id]">["params"] }) {
  const access = await requirePermission("users.view");
  const { id } = await params;
  const detail = await getUserDetail(access, id);
  if (!detail) notFound(); // also for accounts outside the viewer's scope: do not reveal they exist

  const { user } = detail;
  const isSelf = user.id === access.user.id;
  const canEditAccess = detail.manageAccess.ok;
  const canEditAccount = detail.manageAccount.ok;
  const denial = !canEditAccess && !detail.manageAccess.ok ? detail.manageAccess.reason : null;

  const [roleOptions, branchOptions] = canEditAccess
    ? [listDelegableRoles(access), await listAssignableBranches(access)]
    : [[], []];

  return (
    <>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-linear-to-br from-sky-100 to-blue-100 text-base font-semibold text-sky-800">
              {user.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("")}
            </span>
            <div>
              <h1 className="text-xl font-semibold text-slate-900">{user.fullName}</h1>
              <p className="text-sm text-slate-600">
                {user.username}
                {user.email && <> · {user.email}</>}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {user.isMainCenter && (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800 ring-1 ring-sky-200 ring-inset">
                <Building aria-hidden className="h-3 w-3" /> Main Center
              </span>
            )}
            <StatusBadge status={user.status} />
          </div>
        </div>
        <dl className="mt-5 grid gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-slate-500">Created</dt>
            <dd className="text-slate-900">{fmt(user.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Last sign-in</dt>
            <dd className="text-slate-900">{fmt(user.lastLoginAt)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Password</dt>
            <dd className="text-slate-900">{user.hasPassword ? "Set" : "Not set yet"}</dd>
          </div>
        </dl>
      </section>

      {(isSelf || denial) && (
        <p className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
          {isSelf ? (
            <span>
              This is your account. Another administrator must change your roles or status.{" "}
              <Link href="/account/password" className="font-medium underline">Change your password</Link>.
            </span>
          ) : (
            DENIAL_MESSAGES[denial!]
          )}
        </p>
      )}

      <section aria-labelledby="access-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 id="access-heading" className="font-semibold text-slate-900">Roles and branches</h2>
        <div className="mt-4">
          {canEditAccess ? (
            <AccessForm
              userId={user.id}
              roles={roleOptions.map(({ code, name, description, scope }) => ({ code, name, description, scope }))}
              branches={branchOptions}
              isMainCenter={user.isMainCenter}
              currentRoles={user.roleCodes as string[]}
              currentBranches={user.branchIds as string[]}
            />
          ) : (
            <div className="grid gap-6 sm:grid-cols-2">
              <ReadOnlyList
                icon={ShieldCheck}
                title="Roles"
                empty="No role"
                items={detail.roles.map((r) => `${r.name}${r.scope === "INSTITUTION" ? " (whole institution)" : ""}`)}
              />
              <ReadOnlyList icon={Building2} title="Branches" empty="No branch" items={detail.branches.map((b) => `${b.name} · ${b.code}`)} />
            </div>
          )}
        </div>
      </section>

      {canEditAccount && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section aria-labelledby="status-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 id="status-heading" className="font-semibold text-slate-900">Account status</h2>
            <p className="mt-0.5 mb-4 text-sm text-slate-500">Suspend or deactivate access. Every change is audited.</p>
            <StatusForm userId={user.id} status={user.status} />
          </section>

          {(user.status === "INVITED" || user.status === "ACTIVE") && (
            <section aria-labelledby="link-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              <h2 id="link-heading" className="font-semibold text-slate-900">Sign-in link</h2>
              <p className="mt-0.5 mb-4 text-sm text-slate-500">
                {user.status === "INVITED"
                  ? "The person has not set a password yet."
                  : "If the person forgot their password, give them a one-time link to set a new one."}
                {detail.openInvitation && <> An open link expires {fmt(detail.openInvitation.expiresAt)}; a new one replaces it.</>}
              </p>
              <LinkPanel userId={user.id} isInvite={user.status === "INVITED"} />
            </section>
          )}
        </div>
      )}

      <section aria-labelledby="history-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 id="history-heading" className="font-semibold text-slate-900">History</h2>
        {detail.activity.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No events yet.</p>
        ) : (
          <ol className="mt-3 divide-y divide-slate-100">
            {detail.activity.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-sm">
                <span className="text-slate-800">
                  {EVENT_LABELS[a.action] ?? a.action}
                  {a.actorName && a.actorName !== user.fullName && <span className="text-slate-500"> · by {a.actorName}</span>}
                  {reasonOf(a.action, a.metadata) && (
                    <span className="block text-xs text-slate-500">Reason: {reasonOf(a.action, a.metadata)}</span>
                  )}
                </span>
                <time dateTime={a.occurredAt.toISOString()} className="text-xs text-slate-500">{fmt(a.occurredAt)}</time>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

const EVENT_LABELS: Record<string, string> = {
  "user.invited": "Account created and invited",
  "user.created.cli": "Account created (command line)",
  "user.invitation.issued": "Sign-in link created",
  "user.invitation.accepted": "Invitation accepted, password set",
  "user.password.reset": "Password set with a reset link",
  "user.access.changed": "Roles or branches changed",
  "user.suspended": "Account suspended",
  "user.deactivated": "Account deactivated",
  "user.reactivated": "Account reactivated",
  "role.granted.cli": "Role granted (command line)",
  "auth.login.succeeded": "Signed in",
  "auth.login.failed": "Failed sign-in attempt",
  "auth.password.changed": "Password changed",
  "auth.password.change_failed": "Wrong current password",
};

/** Reasons typed by administrators on status changes (other events store technical codes). */
const STATUS_EVENTS = new Set(["user.suspended", "user.deactivated", "user.reactivated"]);
function reasonOf(action: string, metadata: unknown): string | null {
  const r = (metadata as { reason?: unknown } | null)?.reason;
  return STATUS_EVENTS.has(action) && typeof r === "string" && r ? r : null;
}

function ReadOnlyList({ icon: Icon, title, items, empty }: { icon: typeof ShieldCheck; title: string; items: string[]; empty: string }) {
  return (
    <div>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <Icon aria-hidden className="h-4 w-4 text-sky-600" /> {title}
      </h3>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">{empty}</p>
      ) : (
        <ul className="mt-2 space-y-1 text-sm text-slate-700">
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
