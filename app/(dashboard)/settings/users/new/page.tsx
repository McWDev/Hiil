import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, UserPlus } from "lucide-react";
import { requirePermission } from "@/src/modules/identity/rbac/access";
import { canManageMainCenterAccounts } from "@/src/modules/identity/rbac/delegation";
import { listAssignableBranches, listDelegableRoles } from "@/src/modules/identity/users/queries";
import { InviteUserForm } from "../_components/invite-user-form";

export const metadata: Metadata = { title: "Invite user · HAMS" };

export default function NewUserPage() {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div>
        <Link href="/settings/users" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-sky-800">
          <ArrowLeft aria-hidden className="h-4 w-4" /> All users
        </Link>
        <div className="mt-4 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
            <UserPlus aria-hidden className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Invite a user</h1>
            <p className="text-sm text-slate-600">
              Create the account, then send the person their one-time link to set a password.
            </p>
          </div>
        </div>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-slate-50" />}>
          <FormGate />
        </Suspense>
      </section>
    </main>
  );
}

async function FormGate() {
  const access = await requirePermission("users.manage");
  const branches = await listAssignableBranches(access);
  const roles = listDelegableRoles(access).map(({ code, name, description, scope }) => ({ code, name, description, scope }));
  return <InviteUserForm roles={roles} branches={branches} canCreateMainCenter={canManageMainCenterAccounts(access)} />;
}
