import {
  ArrowLeftRight,
  BookOpen,
  Building2,
  CalendarCheck,
  ChartColumn,
  ClipboardList,
  GraduationCap,
  LayoutDashboard,
  Settings,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "@/src/modules/identity/rbac/catalog";

/**
 * Navigation + module catalogue (docs/IMPLEMENTATION_ROADMAP.md phases).
 * `available: false` items are shown as "coming soon" until their phase ships.
 * Tone class strings are written out in full so Tailwind can detect them.
 */
export type Tone = "sky" | "indigo" | "violet" | "teal" | "cyan" | "amber" | "emerald" | "blue" | "slate";

export const TONES: Record<Tone, { tile: string; icon: string; ring: string }> = {
  sky: { tile: "bg-sky-50", icon: "text-sky-600", ring: "group-hover:ring-sky-200" },
  indigo: { tile: "bg-indigo-50", icon: "text-indigo-600", ring: "group-hover:ring-indigo-200" },
  violet: { tile: "bg-violet-50", icon: "text-violet-600", ring: "group-hover:ring-violet-200" },
  teal: { tile: "bg-teal-50", icon: "text-teal-600", ring: "group-hover:ring-teal-200" },
  cyan: { tile: "bg-cyan-50", icon: "text-cyan-600", ring: "group-hover:ring-cyan-200" },
  amber: { tile: "bg-amber-50", icon: "text-amber-600", ring: "group-hover:ring-amber-200" },
  emerald: { tile: "bg-emerald-50", icon: "text-emerald-600", ring: "group-hover:ring-emerald-200" },
  blue: { tile: "bg-blue-50", icon: "text-blue-600", ring: "group-hover:ring-blue-200" },
  slate: { tile: "bg-slate-100", icon: "text-slate-600", ring: "group-hover:ring-slate-200" },
};

export type AppModule = {
  key: string;
  label: string;
  description: string;
  href: string;
  icon: LucideIcon;
  tone: Tone;
  phase: number;
  available: boolean;
  /** Shown to users holding any of these permissions (deny by default). Empty = everyone signed in. */
  permissions: readonly Permission[];
};

export const DASHBOARD: AppModule = {
  key: "dashboard",
  label: "Dashboard",
  description: "Overview",
  href: "/dashboard",
  icon: LayoutDashboard,
  tone: "sky",
  phase: 2,
  available: true,
  permissions: [],
};

export const MODULES: AppModule[] = [
  { key: "branches", label: "Branches", description: "Create, open and suspend branches", href: "/branches", icon: Building2, tone: "sky", phase: 3, available: true, permissions: ["branches.view"] },
  { key: "students", label: "Students", description: "Admissions, profiles and status", href: "/students", icon: GraduationCap, tone: "indigo", phase: 4, available: true, permissions: ["students.view"] },
  { key: "academics", label: "Academics", description: "Years, terms, courses and classes", href: "/academics", icon: BookOpen, tone: "violet", phase: 4, available: true, permissions: ["academics.view"] },
  { key: "attendance", label: "Attendance", description: "Daily registers and summaries", href: "/attendance", icon: CalendarCheck, tone: "teal", phase: 5, available: true, permissions: ["attendance.record", "attendance.report"] },
  { key: "exams", label: "Examinations", description: "Marks, grading and results", href: "/exams", icon: ClipboardList, tone: "cyan", phase: 5, available: true, permissions: ["exams.view", "exams.manage", "exams.marks.enter", "exams.results.publish"] },
  { key: "finance", label: "Finance", description: "Fees, payments and receipts", href: "/finance", icon: Wallet, tone: "emerald", phase: 6, available: true, permissions: ["finance.view", "finance.charges.manage", "finance.payments.record", "finance.payments.reverse", "finance.waivers.approve"] },
  { key: "hrm", label: "HR & Payroll", description: "Staff, leave and payroll", href: "/hrm", icon: UsersRound, tone: "amber", phase: 7, available: false, permissions: ["hrm.staff.view"] },
  { key: "transfers", label: "Transfers", description: "Move students between branches", href: "/students/transfers", icon: ArrowLeftRight, tone: "blue", phase: 8, available: true, permissions: ["transfers.view", "students.transfer.request"] },
  { key: "reports", label: "Reports", description: "Dashboards and exports", href: "/reports", icon: ChartColumn, tone: "slate", phase: 9, available: false, permissions: ["reports.view"] },
];

export const SETTINGS: AppModule = {
  key: "settings",
  label: "Settings",
  description: "Users, roles and configuration",
  href: "/settings/users",
  icon: Settings,
  tone: "slate",
  phase: 2,
  available: true,
  permissions: ["users.view", "roles.assign", "settings.manage"],
};

/** Roadmap phases 0–10 (11 total). Phases 0–5 done; phase 6 (finance) is in progress. */
export const ROADMAP = {
  completedPhases: 6,
  totalPhases: 11,
  currentPhase: 6,
  currentLabel: "Finance",
  currentDetail: "Fees, payments, receipts and waivers are live. Next: expenses and finance reports.",
};
