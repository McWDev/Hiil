import { Suspense } from "react";
import { CalendarCheck } from "lucide-react";
import { SectionTabs, SectionTabsStatic, type Tab } from "@/src/shared/ui/section-tabs";

const TABS: Tab[] = [
  { href: "/attendance", label: "Daily registers", exact: true },
  { href: "/attendance/reports", label: "Reports" },
];

/** Attendance area: header and tabs. Every page checks its own permission. */
export default function AttendanceLayout({ children }: LayoutProps<"/attendance">) {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-100 text-teal-700">
          <CalendarCheck aria-hidden className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Attendance</h1>
          <p className="text-sm text-slate-600">Daily class registers and attendance summaries.</p>
        </div>
      </div>
      <Suspense fallback={<SectionTabsStatic tabs={TABS} label="Attendance" />}>
        <SectionTabs tabs={TABS} label="Attendance" />
      </Suspense>
      {children}
    </main>
  );
}
