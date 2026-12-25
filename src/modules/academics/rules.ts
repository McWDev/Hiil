/**
 * Academic setup rules (FUNCTIONAL_REQUIREMENTS §4), shared by server and UI.
 * No database access.
 */
import type { AcademicYearStatus } from "@/src/shared/db/schema";
import { canEverywhere, canOperate, type Access } from "@/src/modules/identity/rbac/policy";

export const YEAR_STATUS_LABEL: Record<AcademicYearStatus, string> = {
  PLANNED: "Planned",
  ACTIVE: "Current",
  CLOSED: "Closed",
};

export type YearAction = "activate" | "close";
export const YEAR_ACTIONS: Record<YearAction, { from: AcademicYearStatus; to: AcademicYearStatus; label: string; explain: string }> = {
  activate: {
    from: "PLANNED",
    to: "ACTIVE",
    label: "Make current",
    explain: "Makes this the institution's current academic year. Close the current one first.",
  },
  close: {
    from: "ACTIVE",
    to: "CLOSED",
    label: "Close year",
    explain: "Ends the year. Its terms and classes become read-only; history is kept.",
  },
};

/** The institution calendar (years, terms) and the course list are Main Center's to manage. */
export const canManageCalendar = (access: Access) => canEverywhere(access, "academics.manage");

/** Classes are managed per branch, and only while the branch is active. */
export const canManageClasses = (access: Access, branch: { id: string; status: string }) =>
  canOperate(access, "academics.manage", branch.id, branch.status);

/** Inclusive date ranges as ISO days ("2026-09-01"). */
export type DayRange = { startsOn: string; endsOn: string };

export const rangesOverlap = (a: DayRange, b: DayRange) => a.startsOn <= b.endsOn && b.startsOn <= a.endsOn;

export const rangeWithin = (inner: DayRange, outer: DayRange) => inner.startsOn >= outer.startsOn && inner.endsOn <= outer.endsOn;

/** Course codes: 2–40 capitals, digits and dashes, e.g. "MATH" or "ENG-101". */
export const COURSE_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{0,38}[A-Z0-9]$/;
