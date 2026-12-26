import { Suspense } from "react";
import { Wallet } from "lucide-react";
import { SectionTabs, SectionTabsStatic, type Tab } from "@/src/shared/ui/section-tabs";

const TABS: Tab[] = [
  { href: "/finance", label: "Balances", exact: true },
  { href: "/finance/payments", label: "Payments" },
  { href: "/finance/plans", label: "Fee plans" },
  { href: "/finance/waivers", label: "Waivers" },
  { href: "/finance/categories", label: "Fee categories" },
];

/** Finance area: header and tabs. Every page checks its own permission. */
export default function FinanceLayout({ children }: LayoutProps<"/finance">) {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex items-center gap-3 print:hidden">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
          <Wallet aria-hidden className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Finance</h1>
          <p className="text-sm text-slate-600">Fees, charges, payments and receipts.</p>
        </div>
      </div>
      <div className="print:hidden">
        <Suspense fallback={<SectionTabsStatic tabs={TABS} label="Finance" />}>
          <SectionTabs tabs={TABS} label="Finance" />
        </Suspense>
      </div>
      {children}
    </main>
  );
}
