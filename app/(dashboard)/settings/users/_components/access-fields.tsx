"use client";

import Link from "next/link";
import { Building2, ShieldCheck } from "lucide-react";
import { FieldError } from "@/src/shared/ui/form";

export type RoleOption = { code: string; name: string; description: string; scope: "INSTITUTION" | "BRANCH" };
export type BranchOption = { id: string; code: string; name: string; status: string };

/**
 * Role and branch checkboxes shared by the invite and edit forms.
 * Only roles/branches the administrator may assign are offered; the server re-checks everything.
 */
export function AccessFields({
  roles,
  branches,
  isMainCenter,
  defaultRoles = [],
  defaultBranches = [],
  roleErrors,
  branchErrors,
  disabled = false,
}: {
  roles: RoleOption[];
  branches: BranchOption[];
  isMainCenter: boolean;
  defaultRoles?: string[];
  defaultBranches?: string[];
  roleErrors?: string[];
  branchErrors?: string[];
  disabled?: boolean;
}) {
  const institutionRoles = roles.filter((r) => r.scope === "INSTITUTION");
  const branchRoles = roles.filter((r) => r.scope === "BRANCH");

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <fieldset disabled={disabled} aria-describedby={roleErrors?.length ? "roles-error" : undefined}>
        <legend className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <ShieldCheck aria-hidden className="h-4 w-4 text-sky-600" /> Roles
        </legend>
        <p className="mt-0.5 text-xs text-slate-500">
          Roles decide what the person can do.{" "}
          <Link href="/settings/roles" target="_blank" className="font-medium text-sky-800 underline">
            Compare roles
          </Link>
        </p>
        {roles.length === 0 && <p className="mt-3 text-sm text-slate-500">You cannot assign any roles.</p>}
        {institutionRoles.length > 0 && (
          <RoleGroup
            title="Whole institution"
            hint={isMainCenter ? "Applies to every branch." : "Only for Main Center accounts."}
            roles={institutionRoles}
            defaults={defaultRoles}
            disabled={!isMainCenter}
          />
        )}
        {branchRoles.length > 0 && (
          <RoleGroup title="In assigned branches" hint="Applies only to the branches ticked." roles={branchRoles} defaults={defaultRoles} />
        )}
        <FieldError id="roles-error" errors={roleErrors} />
      </fieldset>

      <fieldset disabled={disabled} aria-describedby={branchErrors?.length ? "branches-error" : undefined}>
        <legend className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Building2 aria-hidden className="h-4 w-4 text-sky-600" /> Branches
        </legend>
        <p className="mt-0.5 text-xs text-slate-500">Branch roles only work in these branches.</p>
        {branches.length === 0 ? (
          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
            No branches available yet. Branches are added in the Branches module.
          </p>
        ) : (
          <ul className="mt-3 space-y-1.5">
            {branches.map((b) => (
              <li key={b.id}>
                <label className="flex items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    name="branchIds"
                    value={b.id}
                    defaultChecked={defaultBranches.includes(b.id)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-500"
                  />
                  <span className="text-sm">
                    <span className="font-medium text-slate-900">{b.name}</span>{" "}
                    <span className="text-slate-500">· {b.code}</span>
                    {b.status !== "ACTIVE" && (
                      <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                        {b.status === "APPROVED" ? "Approved, not active yet" : b.status.toLowerCase()}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <FieldError id="branches-error" errors={branchErrors} />
      </fieldset>
    </div>
  );
}

function RoleGroup({
  title,
  hint,
  roles,
  defaults,
  disabled = false,
}: {
  title: string;
  hint: string;
  roles: RoleOption[];
  defaults: string[];
  disabled?: boolean;
}) {
  return (
    <div className="mt-3">
      <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
        {title} <span className="font-normal normal-case">· {hint}</span>
      </p>
      <ul className="mt-1.5 space-y-1">
        {roles.map((r) => (
          <li key={r.code}>
            <label className={`flex items-start gap-2.5 rounded-lg px-2 py-1.5 ${disabled ? "opacity-50" : "hover:bg-slate-50"}`}>
              <input
                type="checkbox"
                name="roleCodes"
                value={r.code}
                defaultChecked={defaults.includes(r.code)}
                disabled={disabled}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-500"
              />
              <span className="text-sm">
                <span className="font-medium text-slate-900">{r.name}</span>
                <span className="block text-xs text-slate-500">{r.description}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
