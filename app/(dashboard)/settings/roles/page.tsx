import type { Metadata } from "next";
import { Suspense } from "react";
import { Building, Building2, Check, CircleAlert, ShieldCheck, UsersRound } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { canEverywhere } from "@/src/modules/identity/rbac/policy";
import { getRolesOverview, type RoleOverview } from "@/src/modules/identity/rbac/overview";

export const metadata: Metadata = { title: "Roles · HAMS" };

export default function RolesPage() {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
          <ShieldCheck aria-hidden className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Roles</h1>
          <p className="text-sm text-slate-600">
            What each role can do. Roles are built into HAMS; give people roles from their user page.
          </p>
        </div>
      </div>
      <Suspense fallback={<div className="h-[40rem] animate-pulse rounded-2xl bg-white" />}>
        <RolesView />
      </Suspense>
    </main>
  );
}

async function RolesView() {
  const access = await requirePermission("users.view");
  const { roles, groups, drift } = await getRolesOverview(access);
  const countsScope = canEverywhere(access, "users.view") ? "in the institution" : "in your branches";

  return (
    <>
      {drift.length > 0 && canEverywhere(access, "settings.manage") && (
        <div role="alert" className="flex gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <CircleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            These roles differ from the built-in definitions: {drift.join(", ")}. Run <code className="font-mono">npm run db:seed</code> to restore them.
          </span>
        </div>
      )}

      <section aria-labelledby="roles-heading">
        <h2 id="roles-heading" className="sr-only">Roles</h2>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {roles.map((r) => (
            <RoleCard key={r.code} role={r} countsScope={countsScope} />
          ))}
        </ul>
      </section>

      <section aria-labelledby="matrix-heading" className="rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 id="matrix-heading" className="font-semibold text-slate-900">Compare permissions</h2>
          <p className="text-sm text-slate-500">
            A tick means the role includes the permission. Branch roles apply only in the person&apos;s assigned branches.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <caption className="sr-only">Permissions by role</caption>
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 z-10 min-w-64 border-b border-slate-200 bg-white px-5 py-3 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                  Permission
                </th>
                {roles.map((r) => (
                  <th key={r.code} scope="col" className="min-w-24 border-b border-slate-200 px-2 py-3 text-center align-bottom text-xs font-medium text-slate-700">
                    <a href={`#role-${r.code}`} className="hover:text-sky-800">{r.name}</a>
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.key}>
                <tr>
                  <th scope="colgroup" colSpan={roles.length + 1} className="sticky left-0 bg-slate-50 px-5 py-2 text-left text-xs font-semibold tracking-wide text-slate-600 uppercase">
                    {g.label}
                  </th>
                </tr>
                {g.permissions.map((p) => (
                  <tr key={p.code} className="hover:bg-sky-50/50">
                    <th scope="row" className="sticky left-0 z-10 border-b border-slate-100 bg-white px-5 py-2 text-left font-normal">
                      <span className="block text-slate-800">{p.description}</span>
                      <code className="text-[11px] text-slate-400">{p.code}</code>
                    </th>
                    {roles.map((r) => {
                      const has = r.permissions.includes(p.code);
                      return (
                        <td key={r.code} className="border-b border-slate-100 px-2 py-2 text-center">
                          {has ? (
                            <Check aria-label="Yes" className="mx-auto h-4 w-4 text-sky-700" />
                          ) : (
                            <span aria-label="No" className="text-slate-300">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </section>
    </>
  );
}

function RoleCard({ role, countsScope }: { role: RoleOverview; countsScope: string }) {
  const institution = role.scope === "INSTITUTION";
  return (
    <li id={`role-${role.code}`} className="flex scroll-mt-24 flex-col rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold text-slate-900">{role.name}</h3>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
            institution ? "bg-sky-50 text-sky-800 ring-sky-200" : "bg-slate-50 text-slate-700 ring-slate-200"
          }`}
        >
          {institution ? <Building aria-hidden className="h-3 w-3" /> : <Building2 aria-hidden className="h-3 w-3" />}
          {institution ? "Whole institution" : "Assigned branches"}
        </span>
      </div>
      {role.description && <p className="mt-1.5 text-sm text-slate-600">{role.description}</p>}
      <dl className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-slate-500">Permissions</dt>
          <dd className="font-medium text-slate-900">{role.permissions.length}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="flex items-center gap-1.5 text-slate-500">
            <UsersRound aria-hidden className="h-3.5 w-3.5" /> People {countsScope}
          </dt>
          <dd className="font-medium text-slate-900">{role.memberCount}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Can appoint</dt>
          <dd className="mt-0.5 text-slate-800">{role.delegates.length ? role.delegates.join(", ") : "Nobody"}</dd>
        </div>
      </dl>
      {institution && <p className="mt-3 text-xs text-slate-500">Only for Main Center accounts.</p>}
    </li>
  );
}
