import { Suspense } from "react";
import { getAccess } from "@/src/modules/identity/rbac/access";
import { canAny, primaryRoleLabel } from "@/src/modules/identity/rbac/policy";
import { MODULES, SETTINGS } from "@/src/shared/ui/modules";
import { SidebarNav, SidebarSkeleton } from "./_components/sidebar-nav";
import { UserMenu } from "./_components/user-menu";

/**
 * App shell for signed-in pages: sidebar + top bar.
 * The layout does NOT enforce auth (layouts don't re-render on navigation);
 * each page calls requireAccess()/requirePermission(). Per-user parts read
 * the session behind <Suspense> so the shell itself prerenders.
 * Hiding a menu item is only convenience: every page checks permissions itself.
 */
export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen bg-slate-50">
      <Suspense fallback={<SidebarSkeleton />}>
        <Sidebar />
      </Suspense>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-end gap-4 border-b border-slate-200 bg-white/80 px-4 backdrop-blur sm:px-6 lg:px-8">
          <Suspense fallback={<div className="h-10 w-44 animate-pulse rounded-xl bg-slate-100" />}>
            <TopBarUser />
          </Suspense>
        </header>

        <div className="flex-1">{children}</div>
      </div>
    </div>
  );
}

async function Sidebar() {
  const access = await getAccess();
  const visible = access
    ? [...MODULES, SETTINGS].filter((m) => canAny(access, m.permissions)).map((m) => m.key)
    : [];
  return <SidebarNav visible={visible} />;
}

async function TopBarUser() {
  const access = await getAccess();
  if (!access) return null;
  const { user } = access;
  return <UserMenu fullName={user.fullName} username={user.username} roleLabel={primaryRoleLabel(access)} />;
}
