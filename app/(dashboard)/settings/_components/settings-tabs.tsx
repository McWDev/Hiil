"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/settings/users", label: "Users" },
  { href: "/settings/roles", label: "Roles" },
] as const;

function Tabs({ active }: { active: string | null }) {
  return (
    <nav aria-label="Settings" className="flex gap-1 border-b border-slate-200">
      {TABS.map((t) => {
        const on = active === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              on ? "border-sky-600 text-sky-900" : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function SettingsTabs() {
  const pathname = usePathname();
  const active = TABS.find((t) => pathname === t.href || pathname.startsWith(`${t.href}/`))?.href ?? null;
  return <Tabs active={active} />;
}

/** Same tabs without reading the URL: the prerendered placeholder. */
export function SettingsTabsStatic() {
  return <Tabs active={null} />;
}
