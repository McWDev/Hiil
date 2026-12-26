/**
 * Roles and permissions catalogue (docs/RBAC_SECURITY.md §2–3).
 *
 * This file is the single source of truth: `npm run db:seed` copies it into the
 * roles / permissions / role_permissions tables. Pure data, safe to import anywhere.
 *
 * Scope of a role:
 * - INSTITUTION: permissions apply to every branch. Only Main Center accounts
 *   may hold these roles (Main Center is an explicit account attribute).
 * - BRANCH: permissions apply only to the branches assigned to the user.
 *
 * Delegation (docs/RBAC_SECURITY.md §3, FUNCTIONAL_REQUIREMENTS §9): each role
 * lists the roles its holders may assign (`delegates`), within the holder's
 * scope. Nobody can assign a role outside that list, so authority can only
 * flow downwards: Super Admin → Main Center Admin → Branch Admin → branch staff.
 */

export const PERMISSIONS = {
  // Branch governance
  "branches.view": "View branches",
  "branches.create": "Create branches",
  "branches.approve": "Approve or reject branch requests",
  "branches.suspend": "Suspend or reactivate branches",
  "branches.changes.request": "Request changes to branch details",
  // Students
  "students.view": "View student records",
  "students.create": "Register students",
  "students.update": "Update student records",
  "students.transfer.request": "Request student transfers",
  // Transfers
  "transfers.view": "View transfer requests",
  "transfers.approve": "Approve transfer requests",
  "transfers.reject": "Reject transfer requests",
  // Academics
  "academics.view": "View academic setup (years, terms, courses, classes)",
  "academics.manage": "Manage academic setup and enrollments",
  // Attendance
  "attendance.record": "Record attendance",
  "attendance.correct": "Correct submitted attendance",
  "attendance.report": "View attendance reports",
  // Exams
  "exams.view": "View exams and results",
  "exams.manage": "Set up exams",
  "exams.marks.enter": "Enter marks",
  "exams.results.publish": "Publish results",
  // Finance
  "finance.view": "View fees, charges and payments",
  "finance.charges.manage": "Manage fee categories and charges",
  "finance.payments.record": "Record payments and issue receipts",
  "finance.payments.reverse": "Reverse payments",
  "finance.waivers.approve": "Approve fee waivers",
  "finance.expenses.manage": "Manage expenses",
  // HRM
  "hrm.staff.view": "View staff records",
  "hrm.staff.manage": "Manage staff records and leave",
  "hrm.payroll.prepare": "Prepare payroll",
  "hrm.payroll.approve": "Approve payroll",
  // Users and governance
  "users.view": "View user accounts",
  "users.manage": "Create, suspend and reactivate user accounts",
  "roles.assign": "Assign roles and branch access",
  "audit.view": "View the audit log and sign-in activity",
  // Reports
  "reports.view": "View reports",
  "reports.finance.view": "View finance reports and figures",
  "reports.export": "Export reports",
  // Platform
  "settings.manage": "Change platform settings",
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export type RoleScope = "INSTITUTION" | "BRANCH";

export type RoleDefinition = {
  code: string;
  name: string;
  description: string;
  scope: RoleScope;
  permissions: readonly Permission[];
  /** Role codes that holders of this role may assign (needs `roles.assign` too). */
  delegates: readonly string[];
};

/** Branch-level staff roles a Branch Admin may appoint in their own branches. */
const BRANCH_STAFF = ["ACADEMIC_MANAGER", "TEACHER", "EXAM_OFFICER", "FINANCE_MANAGER", "CASHIER", "HR_MANAGER"];

/** Every read permission ("*.view", including reports.finance.view). */
const VIEW_ALL: Permission[] = ALL_PERMISSIONS.filter((p) => p.endsWith(".view"));

export const ROLES: readonly RoleDefinition[] = [
  {
    code: "SUPER_ADMIN",
    name: "Super Admin",
    description: "Platform configuration and emergency administration. Keep this role to very few people.",
    scope: "INSTITUTION",
    permissions: ALL_PERMISSIONS,
    delegates: ["SUPER_ADMIN", "MAIN_CENTER_ADMIN", "AUDITOR", "BRANCH_ADMIN", ...BRANCH_STAFF],
  },
  {
    code: "MAIN_CENTER_ADMIN",
    name: "Main Center Admin",
    description: "Branch and transfer approvals, central reports and user governance.",
    scope: "INSTITUTION",
    permissions: [
      ...VIEW_ALL,
      "branches.create",
      "branches.approve",
      "branches.suspend",
      "academics.manage", // the institution calendar and courses are central (classes too, where needed)
      "transfers.approve",
      "transfers.reject",
      "attendance.report",
      "exams.manage", // the grading scale is central; Main Center can also run any branch's exams
      "exams.results.publish",
      "finance.charges.manage", // fee categories are central; Main Center can also help any branch
      "finance.waivers.approve",
      "hrm.payroll.approve",
      "users.manage",
      "roles.assign",
      "reports.export",
    ],
    delegates: ["AUDITOR", "BRANCH_ADMIN", ...BRANCH_STAFF],
  },
  {
    code: "AUDITOR",
    name: "Auditor",
    description: "Read-only access to records, reports and the audit log.",
    scope: "INSTITUTION",
    permissions: [...VIEW_ALL, "attendance.report", "reports.export"], // VIEW_ALL includes reports.finance.view
    delegates: [],
  },
  {
    code: "BRANCH_ADMIN",
    name: "Branch Admin",
    description: "Runs branch operations and local users within delegated limits.",
    scope: "BRANCH",
    permissions: [
      "branches.view",
      "branches.changes.request",
      "students.view",
      "students.create",
      "students.update",
      "students.transfer.request",
      "transfers.view",
      "academics.view",
      "attendance.report",
      "exams.view",
      "finance.view",
      "finance.waivers.approve",
      "hrm.staff.view",
      "users.view",
      "users.manage",
      "roles.assign",
      "reports.view",
      "reports.finance.view",
      "reports.export",
    ],
    delegates: BRANCH_STAFF,
  },
  {
    code: "ACADEMIC_MANAGER",
    name: "Academic Manager",
    description: "Academic setup, enrollment and academic reports.",
    scope: "BRANCH",
    permissions: [
      "branches.view",
      "students.view",
      "students.create",
      "students.update",
      "students.transfer.request",
      "transfers.view",
      "academics.view",
      "academics.manage",
      "attendance.record",
      "attendance.correct",
      "attendance.report",
      "exams.view",
      "reports.view",
    ],
    delegates: [],
  },
  {
    code: "TEACHER",
    name: "Teacher",
    description: "Attendance and mark entry for assigned classes.",
    scope: "BRANCH",
    permissions: ["students.view", "academics.view", "attendance.record", "exams.view", "exams.marks.enter"],
    delegates: [],
  },
  {
    code: "EXAM_OFFICER",
    name: "Exam Officer",
    description: "Exam setup, marks administration and result publishing.",
    scope: "BRANCH",
    permissions: [
      "students.view",
      "academics.view",
      "exams.view",
      "exams.manage",
      "exams.marks.enter",
      "exams.results.publish",
      "reports.view",
    ],
    delegates: [],
  },
  {
    code: "FINANCE_MANAGER",
    name: "Finance Manager",
    description: "Charges, payment review and reversals, expenses and finance reports.",
    scope: "BRANCH",
    permissions: [
      "students.view",
      "finance.view",
      "finance.charges.manage",
      "finance.payments.record",
      "finance.payments.reverse",
      "finance.expenses.manage",
      "reports.view",
      "reports.finance.view",
      "reports.export",
    ],
    delegates: [],
  },
  {
    code: "CASHIER",
    name: "Cashier",
    description: "Records payments and issues receipts. Cannot reverse payments.",
    scope: "BRANCH",
    permissions: ["students.view", "finance.view", "finance.payments.record"],
    delegates: [],
  },
  {
    code: "HR_MANAGER",
    name: "HR Manager",
    description: "Staff records, leave and payroll preparation.",
    scope: "BRANCH",
    permissions: ["branches.view", "hrm.staff.view", "hrm.staff.manage", "hrm.payroll.prepare", "reports.view"],
    delegates: [],
  },
];

export const ROLE_BY_CODE = new Map(ROLES.map((r) => [r.code, r]));

/** The permission group ("module") of a code, e.g. "finance.payments.record" → "finance". */
export const permissionModule = (code: Permission) => code.split(".")[0]!;
