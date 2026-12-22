import Link from "next/link";
import { Suspense } from "react";
import { getCurrentSession } from "@/src/shared/auth/dal";
import { logout } from "./actions";

/**
 * Shell for all signed-in pages. The layout does NOT enforce auth (layouts don't
 * re-render on navigation); each page calls requireSession(). The user menu reads
 * the session behind <Suspense> so the header itself prerenders.
 */
export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen flex-col bg-sky-50/60">
      <header className="border-t-4 border-t-red-600 border-b border-b-sky-100 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/dashboard" className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-600 text-sm font-bold text-white ring-2 ring-sky-200">
              H
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold text-slate-900">HAMS</span>
              <span className="hidden text-xs text-slate-500 sm:block">Hiil Aid Management System</span>
            </span>
          </Link>

          <Suspense fallback={<div className="h-9 w-40 animate-pulse rounded-lg bg-sky-50" />}>
            <UserMenu />
          </Suspense>
        </div>
      </header>

      <div className="flex-1">{children}</div>
    </div>
  );
}

async function UserMenu() {
  const session = await getCurrentSession();
  if (!session) return null;
  const { user } = session;
  const initials = user.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

  return (
    <div className="flex items-center gap-3">
      <div className="hidden text-right sm:block">
        <p className="text-sm font-medium text-slate-900">{user.fullName}</p>
        <p className="text-xs text-slate-500">
          {user.isMainCenter ? "Main Center" : "Branch staff"} · {user.username}
        </p>
      </div>
      <span
        aria-hidden="true"
        className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-100 text-sm font-semibold text-sky-800"
      >
        {initials}
      </span>
      <form action={logout}>
        <button
          type="submit"
          className="rounded-lg border border-sky-200 px-3 py-2 text-sm font-medium text-sky-800 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
