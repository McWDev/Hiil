"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { DASHBOARD, MODULES, SETTINGS, type AppModule } from "@/src/shared/ui/modules";

function NavItem({ item, active, onNavigate }: { item: AppModule; active: boolean; onNavigate?: () => void }) {
  const Icon = item.icon;
  if (!item.available) {
    return (
      <span
        aria-disabled="true"
        title={`Coming in phase ${item.phase}`}
        className="flex cursor-default items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-400"
      >
        <Icon aria-hidden className="h-[18px] w-[18px]" />
        <span className="flex-1">{item.label}</span>
        <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">Soon</span>
      </span>
    );
  }
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
        active ? "bg-sky-100 text-sky-900" : "text-slate-700 hover:bg-sky-50 hover:text-sky-900"
      }`}
    >
      <Icon aria-hidden className={`h-[18px] w-[18px] ${active ? "text-sky-700" : "text-slate-500"}`} />
      <span>{item.label}</span>
    </Link>
  );
}

/** `visible`: module keys this user may see (decided on the server); null while loading. */
type Visible = readonly string[] | null;

function NavList({ visible, onNavigate }: { visible: Visible; onNavigate?: () => void }) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const modules = visible ? MODULES.filter((m) => visible.includes(m.key)) : [];
  const showSettings = visible?.includes(SETTINGS.key) ?? false;
  return (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4">
      <div className="space-y-1">
        <NavItem item={DASHBOARD} active={isActive(DASHBOARD.href)} onNavigate={onNavigate} />
      </div>
      {visible === null ? (
        <div aria-hidden className="space-y-2 px-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-7 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      ) : modules.length > 0 ? (
        <div>
          <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Modules</p>
          <div className="space-y-1">
            {modules.map((m) => (
              <NavItem key={m.key} item={m} active={isActive(m.href)} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      ) : null}
      {showSettings && (
        <div className="mt-auto space-y-1 border-t border-slate-100 pt-4">
          <NavItem item={SETTINGS} active={isActive(SETTINGS.href)} onNavigate={onNavigate} />
        </div>
      )}
    </nav>
  );
}

function Brand() {
  return (
    <Link href="/dashboard" className="flex items-center gap-3 px-5 py-5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-linear-to-br from-sky-400 to-blue-600 text-sm font-bold text-white shadow-sm shadow-sky-500/30">
        H
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-semibold text-slate-900">HAMS</span>
        <span className="block text-xs text-slate-500">Hiil Aid Management</span>
      </span>
    </Link>
  );
}

/** Desktop: fixed sidebar. Mobile: menu button that opens a slide-over drawer. */
export function SidebarNav({ visible }: { visible: Visible }) {
  const [open, setOpen] = useState(false);

  // Close the drawer on Escape (links close it via onNavigate).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <Brand />
        <NavList visible={visible} />
      </aside>

      {/* Mobile menu button (rendered into the top bar area via fixed position) */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open menu"
        aria-expanded={open}
        className="fixed top-3 left-3 z-30 flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-sky-50 lg:hidden"
      >
        <Menu aria-hidden className="h-5 w-5" />
      </button>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-slate-900/30" onClick={() => setOpen(false)} />
          <aside className="relative flex h-full w-72 max-w-[85%] flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between pr-3">
              <Brand />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <X aria-hidden className="h-5 w-5" />
              </button>
            </div>
            <NavList visible={visible} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}
    </>
  );
}

/**
 * Static placeholder while the user's permissions load. It must not read the
 * URL (usePathname), so it can be part of every page's prerendered shell.
 */
export function SidebarSkeleton() {
  return (
    <aside aria-hidden className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
      <Brand />
      <div className="space-y-2 px-6 py-4">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-7 animate-pulse rounded-lg bg-slate-100" />
        ))}
      </div>
    </aside>
  );
}
