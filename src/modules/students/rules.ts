/**
 * Student rules shared by the server (enforcement) and the UI. No database access.
 * FUNCTIONAL_REQUIREMENTS ST-01..ST-07.
 */
import type { StudentStatus } from "@/src/shared/db/schema";

export const STUDENT_STATUS_LABEL: Record<StudentStatus, string> = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
  GRADUATED: "Graduated",
  WITHDRAWN: "Withdrawn",
  TRANSFERRED: "Transferred",
};

/**
 * Status changes a branch may make (ST-04). TRANSFERRED is set only by the
 * transfer workflow (ST-07), and a graduation is final.
 */
export const STATUS_CHANGES: Record<StudentStatus, readonly StudentStatus[]> = {
  ACTIVE: ["INACTIVE", "GRADUATED", "WITHDRAWN"],
  INACTIVE: ["ACTIVE", "GRADUATED", "WITHDRAWN"],
  WITHDRAWN: ["ACTIVE"],
  GRADUATED: [],
  TRANSFERRED: [],
};

/** Label for the action that moves a student to `to`. */
export const STATUS_ACTION: Record<StudentStatus, { label: string; explain: string }> = {
  ACTIVE: { label: "Mark active", explain: "The student is studying in the branch again." },
  INACTIVE: { label: "Mark inactive", explain: "Temporarily not studying, e.g. a break or long absence." },
  GRADUATED: { label: "Mark graduated", explain: "Completed their studies. This cannot be undone." },
  WITHDRAWN: { label: "Withdraw", explain: "Left the institution. The record and history are kept." },
  TRANSFERRED: { label: "Transfer", explain: "Moved to another branch through the transfer workflow." },
};

export const canChangeStatus = (from: StudentStatus, to: StudentStatus) => STATUS_CHANGES[from].includes(to);

export const GENDERS = ["FEMALE", "MALE"] as const;
export type Gender = (typeof GENDERS)[number];
export const GENDER_LABEL: Record<Gender, string> = { FEMALE: "Female", MALE: "Male" };

/** "2026-00001": year of registration, then the institution-wide sequence. */
export const STUDENT_NUMBER_PATTERN = /^\d{4}-\d{5,}$/;

export function studentName(s: { firstName: string; middleName?: string | null; lastName: string }): string {
  return [s.firstName, s.middleName, s.lastName].filter(Boolean).join(" ");
}

/** Normalises a name part for duplicate matching: trimmed, single spaces, lower case. */
export const matchKey = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();
