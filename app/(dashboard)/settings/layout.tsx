import { Suspense } from "react";
import { SettingsTabs, SettingsTabsStatic } from "./_components/settings-tabs";

/** Settings area: tabs above each page. Every page still checks its own permission. */
export default function SettingsLayout({ children }: LayoutProps<"/settings">) {
  return (
    <>
      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
        <Suspense fallback={<SettingsTabsStatic />}>
          <SettingsTabs />
        </Suspense>
      </div>
      {children}
    </>
  );
}
