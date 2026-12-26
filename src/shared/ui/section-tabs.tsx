"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type Tab = { href: string; label: string; /** Matches only this exact path. */ exact?: boolean };

function Tabs({ tabs, label, active }: { tabs: readonly Tab[]; label: string; active: string | null }) {
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto border-b border-slate-200">
      {tabs.map((t) => {
        const on = active === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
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

/** Tabs for a section of the app; reads the URL, so render it inside <Suspense>. */
export function SectionTabs({ tabs, label }: { tabs: readonly Tab[]; label: string }) {
  const pathname = usePathname();
  // The most specific matching tab wins (so "/exams/grading" beats "/exams").
  const active =
    tabs
      .filter((t) => (t.exact ? pathname === t.href : pathname === t.href || pathname.startsWith(`${t.href}/`)))
      .sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
  return <Tabs tabs={tabs} label={label} active={active} />;
}

/** Same tabs without reading the URL: the prerendered placeholder. */
export function SectionTabsStatic({ tabs, label }: { tabs: readonly Tab[]; label: string }) {
  return <Tabs tabs={tabs} label={label} active={null} />;
}
