import type { Metadata } from "next";
import { Suspense } from "react";
import {
  Activity,
  KeyRound,
  LogIn,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { requireSession } from "@/src/shared/auth/dal";
import { getInstitutionStats, getMyRecentActivity } from "@/src/modules/identity/dashboard-stats";
import { MODULES, ROADMAP, TONES } from "@/src/shared/ui/modules";

export const metadata: Metadata = {
  title: "Dashboard · HAMS",
};

export default function DashboardPage() {
  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <Suspense fallback={<div className="h-36 animate-pulse rounded-2xl bg-sky-100/60" />}>
        <Welcome />
      </Suspense>

      <Suspense fallback={<StatsSkeleton />}>
        <Stats />
      </Suspense>

      <div className="grid gap-8 xl:grid-cols-3">
        <section aria-labelledby="modules-heading" className="xl:col-span-2">
          <div className="mb-4 flex items-end justify-between">
            <div>
              <h2 id="modules-heading" className="text-lg font-semibold text-slate-900">
                Modules
              </h2>
              <p className="text-sm text-slate-500">Each module opens as its phase is delivered.</p>
            </div>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {MODULES.map((m) => {
              const tone = TONES[m.tone];
              const Icon = m.icon;
              return (
                <li
                  key={m.key}
                  className="group flex gap-4 rounded-2xl border border-slate-200 bg-white p-4 ring-4 ring-transparent transition hover:shadow-sm"
                >
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-4 ring-transparent transition ${tone.tile} ${tone.ring}`}
                  >
                    <Icon aria-hidden className={`h-5 w-5 ${tone.icon}`} />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-medium text-slate-900">{m.label}</h3>
                    <p className="mt-0.5 text-sm text-slate-500">{m.description}</p>
                    <p className="mt-2 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                      Coming in phase {m.phase}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="space-y-8">
          <RoadmapCard />
          <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl bg-white" />}>
            <RecentActivity />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

/* ---------------- Sections ---------------- */

async function Welcome() {
  const { user } = await requireSession();
  const firstName = user.fullName.split(/\s+/)[0];
  return (
    <section className="relative overflow-hidden rounded-2xl border border-sky-100 bg-linear-to-br from-sky-100 via-sky-50 to-blue-50 p-6 sm:p-8">
      <div aria-hidden className="absolute -top-16 -right-10 h-56 w-56 rounded-full bg-sky-200/50 blur-2xl" />
      <div aria-hidden className="absolute -bottom-20 right-40 h-40 w-40 rounded-full bg-blue-200/40 blur-2xl" />
      <div className="relative">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-sky-800 shadow-sm">
          <ShieldCheck aria-hidden className="h-3.5 w-3.5" />
          {user.isMainCenter ? "Main Center" : "Branch staff"}
        </span>
        <h1 className="mt-3 text-2xl font-semibold text-slate-900 sm:text-3xl">Welcome back, {firstName}</h1>
        <p className="mt-1 max-w-xl text-slate-600">
          Here is an overview of the Hiil Aid Management System. Use the menu on the left to move between modules.
        </p>
      </div>
    </section>
  );
}

async function Stats() {
  const { user } = await requireSession();
  const stats = await getInstitutionStats(user);

  // Branch users do not get institution-wide numbers.
  if (!stats) {
    return (
      <section aria-label="Your account" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={UserRound} tone="sky" label="Signed in as" value={user.username} />
        <StatCard icon={ShieldCheck} tone="teal" label="Account type" value="Branch staff" />
      </section>
    );
  }

  return (
    <section aria-label="Institution overview" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard icon={Users} tone="sky" label="Active users" value={stats.activeUsers} hint="Accounts that can sign in" />
      <StatCard icon={Activity} tone="indigo" label="Active sessions" value={stats.activeSessions} hint="Signed in right now" />
      <StatCard icon={LogIn} tone="emerald" label="Sign-ins today" value={stats.signIns24h} hint="Last 24 hours" />
      <StatCard
        icon={ShieldAlert}
        tone="amber"
        label="Failed sign-ins"
        value={stats.failedSignIns24h}
        hint={stats.failedSignIns24h > 0 ? "Last 24 hours · review if unexpected" : "Last 24 hours · all clear"}
      />
    </section>
  );
}

function StatCard({
  icon: Icon,
  tone,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  tone: keyof typeof TONES;
  label: string;
  value: number | string;
  hint?: string;
}) {
  const t = TONES[tone];
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-600">{label}</p>
        <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${t.tile}`}>
          <Icon aria-hidden className={`h-[18px] w-[18px] ${t.icon}`} />
        </span>
      </div>
      <p className="mt-3 truncate text-3xl font-semibold tracking-tight text-slate-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function StatsSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-32 animate-pulse rounded-2xl bg-white" />
      ))}
    </div>
  );
}

function RoadmapCard() {
  const pct = Math.round((ROADMAP.completedPhases / ROADMAP.totalPhases) * 100);
  return (
    <section aria-labelledby="roadmap-heading" className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-center gap-2">
        <Sparkles aria-hidden className="h-[18px] w-[18px] text-sky-600" />
        <h2 id="roadmap-heading" className="font-semibold text-slate-900">
          Project progress
        </h2>
      </div>
      <div className="mt-4 flex items-baseline justify-between text-sm">
        <span className="text-slate-600">
          Phase {ROADMAP.currentPhase} of {ROADMAP.totalPhases - 1}
        </span>
        <span className="font-medium text-sky-700">{pct}%</span>
      </div>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-sky-100"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Roadmap progress"
      >
        <div className="h-full rounded-full bg-linear-to-r from-sky-400 to-blue-500" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-4 text-sm font-medium text-slate-900">{ROADMAP.currentLabel}</p>
      <p className="mt-1 text-sm text-slate-500">{ROADMAP.currentDetail}</p>
    </section>
  );
}

const ACTIVITY_LABELS: Record<string, { label: string; icon: LucideIcon; tone: keyof typeof TONES }> = {
  "auth.login.succeeded": { label: "Signed in", icon: LogIn, tone: "emerald" },
  "auth.login.failed": { label: "Failed sign-in attempt", icon: ShieldAlert, tone: "amber" },
  "auth.login.rate_limited": { label: "Sign-in blocked (too many attempts)", icon: ShieldAlert, tone: "amber" },
  "auth.logout": { label: "Signed out", icon: LogOut, tone: "slate" },
  "user.created.cli": { label: "Account created", icon: KeyRound, tone: "sky" },
};

function timeAgo(ageSeconds: number): string {
  const s = Math.max(0, ageSeconds);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

async function RecentActivity() {
  const { user } = await requireSession();
  const items = await getMyRecentActivity(user);

  return (
    <section aria-labelledby="activity-heading" className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-center gap-2">
        <Activity aria-hidden className="h-[18px] w-[18px] text-sky-600" />
        <h2 id="activity-heading" className="font-semibold text-slate-900">
          Your recent activity
        </h2>
      </div>
      {items.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No activity yet.</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {items.map((item) => {
            const meta = ACTIVITY_LABELS[item.action] ?? { label: item.action, icon: Activity, tone: "slate" as const };
            const t = TONES[meta.tone];
            const Icon = meta.icon;
            return (
              <li key={item.id} className="flex items-center gap-3">
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${t.tile}`}>
                  <Icon aria-hidden className={`h-4 w-4 ${t.icon}`} />
                </span>
                <span className="flex-1 text-sm text-slate-700">{meta.label}</span>
                <time dateTime={item.occurredAt.toISOString()} className="text-xs text-slate-500">
                  {timeAgo(item.ageSeconds)}
                </time>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
