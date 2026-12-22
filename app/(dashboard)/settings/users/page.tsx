import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Building, Search, UserPlus, UsersRound } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { can } from "@/src/modules/identity/rbac/policy";
import { listUsers, USER_LIST_LIMIT, type UserStatus } from "@/src/modules/identity/users/queries";
import { userStatuses } from "@/src/shared/db/schema";
import { StatusBadge, STATUS_LABEL } from "./_components/status-badge";
import { inputClass, primaryButton } from "./_components/form-bits";

export const metadata: Metadata = { title: "Users · HAMS" };

export default function UsersPage({ searchParams }: PageProps<"/settings/users">) {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
            <UsersRound aria-hidden className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Users</h1>
            <p className="text-sm text-slate-600">Accounts, roles and branch access.</p>
          </div>
        </div>
        <Suspense fallback={null}>
          <InviteButton />
        </Suspense>
      </div>

      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
        <UserList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function InviteButton() {
  const access = await requirePermission("users.view");
  if (!can(access, "users.manage")) return null;
  return (
    <Link href="/settings/users/new" className={primaryButton}>
      <UserPlus aria-hidden className="h-4 w-4" /> Invite user
    </Link>
  );
}

const fmtDate = (d: Date | null) =>
  d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "Never";

async function UserList({ searchParams }: { searchParams: PageProps<"/settings/users">["searchParams"] }) {
  const access = await requirePermission("users.view");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const status = (userStatuses as readonly string[]).includes(String(sp.status)) ? (sp.status as UserStatus) : undefined;
  const users = await listUsers(access, { q, status });

  return (
    <section className="rounded-2xl border border-slate-200 bg-white">
      <form role="search" className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
        <div className="min-w-56 flex-1">
          <label htmlFor="q" className="sr-only">Search users</label>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input id="q" name="q" type="search" defaultValue={q} placeholder="Search by name, username or email" className={`${inputClass} pl-9`} />
          </div>
        </div>
        <div>
          <label htmlFor="status" className="sr-only">Status</label>
          <select id="status" name="status" defaultValue={status ?? ""} className={inputClass}>
            <option value="">All statuses</option>
            {userStatuses.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
          Filter
        </button>
      </form>

      {users.length === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-slate-500">No accounts match.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 text-xs tracking-wide text-slate-500 uppercase">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">Name</th>
                <th scope="col" className="px-5 py-3 font-medium">Roles</th>
                <th scope="col" className="px-5 py-3 font-medium">Branches</th>
                <th scope="col" className="px-5 py-3 font-medium">Status</th>
                <th scope="col" className="px-5 py-3 font-medium">Last sign-in</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-sky-50/40">
                  <td className="px-5 py-3">
                    <Link href={`/settings/users/${u.id}`} className="font-medium text-slate-900 hover:text-sky-800">
                      {u.fullName}
                    </Link>
                    <span className="block text-xs text-slate-500">
                      {u.username}
                      {u.isMainCenter && (
                        <span className="ml-1.5 inline-flex items-center gap-1 text-sky-700">
                          <Building aria-hidden className="h-3 w-3" /> Main Center
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-slate-700">
                    {u.roleNames.length ? u.roleNames.join(", ") : <span className="text-slate-400">No role</span>}
                  </td>
                  <td className="px-5 py-3 text-slate-700">
                    {u.branchNames.length ? u.branchNames.join(", ") : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-5 py-3"><StatusBadge status={u.status} /></td>
                  <td className="px-5 py-3 text-slate-600">{fmtDate(u.lastLoginAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {users.length === USER_LIST_LIMIT && (
            <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              Showing the first {USER_LIST_LIMIT} accounts. Use search to narrow the list.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
