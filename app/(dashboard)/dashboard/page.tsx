import type { Metadata } from "next";
import { Suspense } from "react";
import {
  Activity,
  Building2,
  GraduationCap,
  KeyRound,
  LogIn,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  UserRoundCog,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { canAny, canEverywhere, primaryRoleLabel } from "@/src/modules/identity/rbac/policy";
import {
  getAccountStatusCounts,
  getMyRecentActivity,
  getSignInSeries,
} from "@/src/modules/identity/dashboard-stats";
import { getOverviewKpis, type KpiScope } from "@/src/modules/reporting/overview";
import { MODULES, ROADMAP, TONES } from "@/src/shared/ui/modules";
import { SignInChart } from "./_components/sign-in-chart";

export const metadata: Metadata = {
  title: "Dashboard · HAMS",
};

export default function DashboardPage() {
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <Suspense fallback={<div className="h-28 animate-pulse rounded-2xl bg-sky-100/60" />}>
        <Welcome />
      </Suspense>

      <Suspense fallback={<div className="h-24 animate-pulse rounded-2xl bg-white" />}>
        <KpiStrip />
      </Suspense>

      <div className="grid gap-6 xl:grid-cols-3">
        {/* Main column: the chart */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 xl:col-span-2">
          <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-slate-50" />}>
            <SignInActivity />
          </Suspense>
        </section>

        {/* Side column: no boxes, sections separated by hairlines */}
        <aside className="divide-y divide-slate-200 xl:pl-2">
          <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-slate-100/60" />}>
            <AccountsByStatus />
          </Suspense>
          <Suspense fallback={<div className="h-48 animate-pulse rounded-xl bg-slate-100/60" />}>
            <RecentActivity />
          </Suspense>
          <Progress />
        </aside>
      </div>

      <Suspense fallback={null}>
        <ModuleList />
      </Suspense>
    </main>
  );
}

/* ---------------- Sections ---------------- */

/** Modules this user's roles give access to (deny by default). */
async function ModuleList() {
  const access = await requireAccess();
  const modules = MODULES.filter((m) => canAny(access, m.permissions));
  if (modules.length === 0) return null;
  return (
    <section aria-labelledby="modules-heading">
      <h2 id="modules-heading" className="mb-3 text-sm font-semibold text-slate-900">
        Modules <span className="font-normal text-slate-500">· open as each phase is delivered</span>
      </h2>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {modules.map((m) => {
          const tone = TONES[m.tone];
          const Icon = m.icon;
          return (
            <li key={m.key} className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition hover:bg-white">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tone.tile}`}>
                <Icon aria-hidden className={`h-[18px] w-[18px] ${tone.icon}`} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-slate-900">{m.label}</span>
                <span className="block truncate text-xs text-slate-500">{m.description}</span>
              </span>
              <span className="shrink-0 text-xs text-slate-400">Phase {m.phase}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

async function Welcome() {
  const access = await requireAccess();
  const { user } = access;
  const firstName = user.fullName.split(/\s+/)[0];
  return (
    <section className="relative overflow-hidden rounded-2xl bg-linear-to-br from-sky-100 via-sky-50 to-blue-50 px-6 py-6 sm:px-8">
      <div aria-hidden className="absolute -top-16 -right-10 h-56 w-56 rounded-full bg-sky-200/50 blur-2xl" />
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Welcome back, {firstName}</h1>
          <p className="mt-1 text-slate-600">Here is what is happening across HAMS today.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-sky-800 shadow-sm">
          <ShieldCheck aria-hidden className="h-3.5 w-3.5" />
          {primaryRoleLabel(access)}
        </span>
      </div>
    </section>
  );
}

const scopeHint = (scope: KpiScope) =>
  scope === "all" ? "Across all branches" : scope.length === 0 ? "No branch assigned to you yet" : "In your branches";

const LG_COLS = ["", "lg:grid-cols-1", "lg:grid-cols-2", "lg:grid-cols-3", "lg:grid-cols-4"] as const;

/**
 * One strip of headline figures (stat-tile contract: label · value · hint).
 * Each figure appears only if the user's roles allow it, scoped to their branches.
 */
async function KpiStrip() {
  const access = await requireAccess();
  if (access.roles.length === 0) return <NoRoleNotice />;
  const k = await getOverviewKpis(access);
  const n = (v: number) => v.toLocaleString("en-US");
  const money = (v: number, currency: string) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      notation: v >= 100_000 ? "compact" : "standard",
      maximumFractionDigits: v >= 100_000 ? 1 : 0,
    }).format(v);

  const items: { icon: LucideIcon; tone: keyof typeof TONES; label: string; value: string; hint: string }[] = [];
  if (k.students) {
    items.push({
      icon: GraduationCap,
      tone: "indigo",
      label: "Active students",
      value: n(k.students.active),
      hint: scopeHint(k.students.scope),
    });
  }
  if (k.finance) {
    const f = k.finance;
    items.push({
      icon: Wallet,
      tone: "emerald",
      label: "Fees collected this month",
      value: money(f.collectedThisMonth, f.currency),
      hint:
        f.scope !== "all" && f.scope.length === 0
          ? scopeHint(f.scope)
          : `${money(f.outstanding, f.currency)} outstanding · ${n(f.paymentsThisMonth)} payments`,
    });
  }
  if (k.branches) {
    const b = k.branches;
    items.push({
      icon: Building2,
      tone: "sky",
      label: b.scope === "all" ? "Total branches" : "Your branches",
      value: n(b.active),
      hint:
        b.scope !== "all" && b.scope.length === 0
          ? scopeHint(b.scope)
          : b.pending > 0
            ? `${n(b.pending)} awaiting approval or activation`
            : "Active",
    });
  }
  if (k.staff) {
    items.push({
      icon: UsersRound,
      tone: "amber",
      label: "Active staff",
      value: n(k.staff.active),
      hint: k.staff.onLeave > 0 ? `${n(k.staff.onLeave)} on leave` : scopeHint(k.staff.scope),
    });
  }
  if (items.length === 0) return null;

  return (
    <section
      aria-label="Key figures"
      className={`grid divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 lg:divide-x ${LG_COLS[items.length]}`}
    >
      {items.map(({ icon: Icon, tone, label, value, hint }) => (
        <div key={label} className="flex items-start gap-3 px-5 py-4">
          <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${TONES[tone].tile}`}>
            <Icon aria-hidden className={`h-4 w-4 ${TONES[tone].icon}`} />
          </span>
          <div className="min-w-0">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="truncate text-2xl font-semibold text-slate-900">{value}</p>
            <p className="truncate text-xs text-slate-500">{hint}</p>
          </div>
        </div>
      ))}
    </section>
  );
}

function NoRoleNotice() {
  return (
    <section className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-5 py-4 text-sm text-sky-900">
      <UserRoundCog aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" />
      <div>
        <p className="font-medium">Your account does not have a role yet.</p>
        <p className="mt-0.5 text-sky-800">
          Ask your branch administrator or the Main Center to give you a role. Until then you can only manage your
          own account.
        </p>
      </div>
    </section>
  );
}

async function SignInActivity() {
  const access = await requireAccess();
  const data = await getSignInSeries(access, 14);
  return <SignInChart data={data} scopeLabel={canEverywhere(access, "audit.view") ? "all users" : "your account"} />;
}

const STATUS_LABELS = { ACTIVE: "Active", INVITED: "Invited", SUSPENDED: "Suspended", DISABLED: "Disabled" } as const;

/** Meter list: one hue (series slot 1), bars on one baseline, value at the tip. */
async function AccountsByStatus() {
  const access = await requireAccess();
  const rows = await getAccountStatusCounts(access);
  if (!rows) return null;
  const max = Math.max(...rows.map((r) => r.count), 1);
  const total = rows.reduce((s, r) => s + r.count, 0);

  return (
    <section aria-labelledby="status-heading" className="pb-6">
      <h2 id="status-heading" className="font-semibold text-slate-900">
        Accounts by status
      </h2>
      <p className="text-sm text-slate-500">{total} accounts in total</p>
      <ul className="mt-4 space-y-3">
        {rows.map((r) => (
          <li key={r.status} className="grid grid-cols-[5.5rem_1fr_2rem] items-center gap-3 text-sm">
            <span className="text-slate-600">{STATUS_LABELS[r.status]}</span>
            <span className="h-2 rounded-full bg-sky-50" aria-hidden>
              {r.count > 0 && (
                <span className="block h-2 rounded-full bg-[#257de0]" style={{ width: `${(r.count / max) * 100}%` }} />
              )}
            </span>
            <span className="text-right font-medium text-slate-900 tabular-nums">{r.count}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const ACTIVITY_LABELS: Record<string, { label: string; icon: LucideIcon; tone: keyof typeof TONES }> = {
  "auth.login.succeeded": { label: "Signed in", icon: LogIn, tone: "emerald" },
  "auth.login.failed": { label: "Failed sign-in attempt", icon: ShieldAlert, tone: "amber" },
  "auth.login.rate_limited": { label: "Sign-in blocked", icon: ShieldAlert, tone: "amber" },
  "auth.logout": { label: "Signed out", icon: LogOut, tone: "slate" },
  "user.created.cli": { label: "Account created", icon: KeyRound, tone: "sky" },
  "auth.password.changed": { label: "Password changed", icon: KeyRound, tone: "sky" },
  "auth.password.change_failed": { label: "Wrong current password", icon: ShieldAlert, tone: "amber" },
  "auth.password.change_blocked": { label: "Password change blocked", icon: ShieldAlert, tone: "amber" },
  "auth.access.denied": { label: "Access denied", icon: ShieldAlert, tone: "amber" },
  "role.granted.cli": { label: "Role granted", icon: ShieldCheck, tone: "sky" },
  "branch.created": { label: "Branch created", icon: Building2, tone: "emerald" },
  "branch.submitted": { label: "Branch request sent", icon: Building2, tone: "sky" },
  "branch.approved": { label: "Branch approved", icon: Building2, tone: "emerald" },
  "branch.rejected": { label: "Branch request rejected", icon: Building2, tone: "slate" },
  "branch.activated": { label: "Branch activated", icon: Building2, tone: "emerald" },
  "branch.suspended": { label: "Branch suspended", icon: Building2, tone: "amber" },
  "branch.reactivated": { label: "Branch reactivated", icon: Building2, tone: "emerald" },
  "branch.archived": { label: "Branch archived", icon: Building2, tone: "slate" },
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
  const { user } = await requireAccess();
  const items = await getMyRecentActivity(user, 5);

  return (
    <section aria-labelledby="activity-heading" className="py-6 first:pt-0">
      <h2 id="activity-heading" className="font-semibold text-slate-900">
        Your recent activity
      </h2>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No activity yet.</p>
      ) : (
        <ol className="mt-3 space-y-2.5">
          {items.map((item) => {
            const meta = ACTIVITY_LABELS[item.action] ?? { label: item.action, icon: Activity, tone: "slate" as const };
            const Icon = meta.icon;
            return (
              <li key={item.id} className="flex items-center gap-3 text-sm">
                <Icon aria-hidden className={`h-4 w-4 shrink-0 ${TONES[meta.tone].icon}`} />
                <span className="flex-1 text-slate-700">{meta.label}</span>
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

/** Meter: accent fill on a lighter step of the same ramp. */
function Progress() {
  const pct = Math.round((ROADMAP.completedPhases / ROADMAP.totalPhases) * 100);
  return (
    <section aria-labelledby="progress-heading" className="pt-6">
      <div className="flex items-baseline justify-between">
        <h2 id="progress-heading" className="font-semibold text-slate-900">
          Project progress
        </h2>
        <span className="text-sm font-medium text-slate-900">{pct}%</span>
      </div>
      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-sky-100"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Roadmap progress"
      >
        <div className="h-full rounded-full bg-[#257de0]" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-3 text-sm text-slate-600">
        <span className="font-medium text-slate-900">
          Phase {ROADMAP.currentPhase}: {ROADMAP.currentLabel}.
        </span>{" "}
        {ROADMAP.currentDetail}
      </p>
    </section>
  );
}
