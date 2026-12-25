import { Suspense } from "react";
import { BookOpen } from "lucide-react";
import { SectionTabs, SectionTabsStatic, type Tab } from "@/src/shared/ui/section-tabs";

const TABS: Tab[] = [
  { href: "/academics", label: "Calendar", exact: true },
  { href: "/academics/programs", label: "Programs" },
  { href: "/academics/classes", label: "Classes" },
];

/** Academics area: header and tabs. Every page checks its own permission. */
export default function AcademicsLayout({ children }: LayoutProps<"/academics">) {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
          <BookOpen aria-hidden className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Academics</h1>
          <p className="text-sm text-slate-600">Academic years, terms, programs and classes.</p>
        </div>
      </div>
      <Suspense fallback={<SectionTabsStatic tabs={TABS} label="Academics" />}>
        <SectionTabs tabs={TABS} label="Academics" />
      </Suspense>
      {children}
    </main>
  );
}
