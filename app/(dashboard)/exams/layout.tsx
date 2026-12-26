import { Suspense } from "react";
import { ClipboardList } from "lucide-react";
import { SectionTabs, SectionTabsStatic, type Tab } from "@/src/shared/ui/section-tabs";

const TABS: Tab[] = [
  { href: "/exams", label: "Exams" },
  { href: "/exams/grading", label: "Grading scale", exact: true },
];

/** Examinations area: header and tabs. Every page checks its own permission. */
export default function ExamsLayout({ children }: LayoutProps<"/exams">) {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-100 text-cyan-700">
          <ClipboardList aria-hidden className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Examinations</h1>
          <p className="text-sm text-slate-600">Exams, mark entry, grading and published results.</p>
        </div>
      </div>
      <Suspense fallback={<SectionTabsStatic tabs={TABS} label="Examinations" />}>
        <SectionTabs tabs={TABS} label="Examinations" />
      </Suspense>
      {children}
    </main>
  );
}
