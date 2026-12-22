import { Suspense } from "react";
import { getCurrentSession } from "@/src/shared/auth/dal";
import { SidebarNav } from "./_components/sidebar-nav";
import { UserMenu } from "./_components/user-menu";

/**
 * App shell for signed-in pages: sidebar + top bar.
 * The layout does NOT enforce auth (layouts don't re-render on navigation);
 * each page calls requireSession(). The user menu reads the session behind
 * <Suspense> so the shell itself prerenders.
 */
export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen bg-slate-50">
      <SidebarNav />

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

async function TopBarUser() {
  const session = await getCurrentSession();
  if (!session) return null;
  const { user } = session;
  return <UserMenu fullName={user.fullName} username={user.username} isMainCenter={user.isMainCenter} />;
}
