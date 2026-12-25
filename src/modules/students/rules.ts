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

/** The suggested Student ID: year, then a serial ("2026-00001"). */
export const STUDENT_NUMBER_PATTERN = /^\d{4}-\d{5,}$/;
/** A Student ID typed by staff: letters, digits, "-" and "/", starting with a letter or digit. */
export const STUDENT_ID_INPUT = /^[A-Za-z0-9][A-Za-z0-9/-]{0,39}$/;

export const studentName = (s: { fullName: string }) => s.fullName;

export const BLOOD_TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "UNKNOWN"] as const;
export type BloodType = (typeof BLOOD_TYPES)[number];
export const BLOOD_TYPE_LABEL: Record<BloodType, string> = {
  "A+": "A+", "A-": "A−", "B+": "B+", "B-": "B−", "AB+": "AB+", "AB-": "AB−", "O+": "O+", "O-": "O−", UNKNOWN: "Not known",
};

export const EDUCATION_LEVELS = ["NONE", "KINDERGARTEN", "PRIMARY", "INTERMEDIATE", "SECONDARY", "VOCATIONAL", "UNIVERSITY"] as const;
export type EducationLevel = (typeof EDUCATION_LEVELS)[number];
export const EDUCATION_LEVEL_LABEL: Record<EducationLevel, string> = {
  NONE: "None",
  KINDERGARTEN: "Kindergarten",
  PRIMARY: "Primary",
  INTERMEDIATE: "Intermediate (middle)",
  SECONDARY: "Secondary",
  VOCATIONAL: "Vocational",
  UNIVERSITY: "University",
};

export const ORPHAN_STATUSES = ["NOT_ORPHAN", "FATHER_DECEASED", "MOTHER_DECEASED", "BOTH_DECEASED", "UNKNOWN"] as const;
export type OrphanStatus = (typeof ORPHAN_STATUSES)[number];
export const ORPHAN_STATUS_LABEL: Record<OrphanStatus, string> = {
  NOT_ORPHAN: "Not an orphan",
  FATHER_DECEASED: "Father deceased",
  MOTHER_DECEASED: "Mother deceased",
  BOTH_DECEASED: "Both parents deceased",
  UNKNOWN: "Unknown",
};

/** Label for a stored choice, or the raw value if it is not one of ours. */
export const labelOf = <K extends string>(labels: Record<K, string>, v: string | null | undefined) =>
  v ? (labels[v as K] ?? v) : null;

/** Whole years between an ISO birth date and an ISO day ("2026-12-25"); null if not computable. */
export function ageOn(dob: string | null | undefined, today: string): number | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
  const [y, m, d] = dob.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = today.split("-").map(Number) as [number, number, number];
  const years = ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
  return years >= 0 ? years : null;
}

/** Normalises a name for duplicate matching: trimmed, single spaces, lower case. */
export const matchKey = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();
