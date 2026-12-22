/**
 * Branch lifecycle (docs/WORKFLOWS.md §1, FUNCTIONAL_REQUIREMENTS BR-02..BR-05).
 * Pure rules shared by the server (enforcement) and the UI (which buttons to show).
 *
 *   PENDING_APPROVAL ──approve──▶ APPROVED ──activate──▶ ACTIVE ◀──reactivate── SUSPENDED
 *          │                                               └──────suspend──────▶
 *          └──reject──▶ REJECTED
 *   APPROVED / ACTIVE / SUSPENDED / REJECTED ──archive──▶ ARCHIVED (final; code never reused)
 *
 * Every decision is a Main Center act: it needs the permission institution-wide.
 */
import type { BranchStatus } from "@/src/shared/db/schema";
import type { Permission } from "@/src/modules/identity/rbac/catalog";
import { canEverywhere, type Access } from "@/src/modules/identity/rbac/policy";

export type BranchAction = "approve" | "reject" | "activate" | "suspend" | "reactivate" | "archive";

export type Transition = {
  from: readonly BranchStatus[];
  to: BranchStatus;
  permission: Permission;
  /** BR-05: suspend/archive need a reason; a rejection must be explained to the requester. */
  reasonRequired: boolean;
  label: string;
  /** Past tense, for messages and the audit trail. */
  done: string;
  explain: string;
};

export const TRANSITIONS: Record<BranchAction, Transition> = {
  approve: {
    from: ["PENDING_APPROVAL"],
    to: "APPROVED",
    permission: "branches.approve",
    reasonRequired: false,
    label: "Approve",
    done: "approved",
    explain: "Approves the request. The branch still needs to be activated before it can operate.",
  },
  reject: {
    from: ["PENDING_APPROVAL"],
    to: "REJECTED",
    permission: "branches.approve",
    reasonRequired: true,
    label: "Reject",
    done: "rejected",
    explain: "Rejects the request. The reason is recorded and shown to the person who sent it.",
  },
  activate: {
    from: ["APPROVED"],
    to: "ACTIVE",
    permission: "branches.approve",
    reasonRequired: false,
    label: "Activate",
    done: "activated",
    explain: "Opens the branch for operations. Assign its staff first, from Settings → Users.",
  },
  suspend: {
    from: ["ACTIVE"],
    to: "SUSPENDED",
    permission: "branches.suspend",
    reasonRequired: true,
    label: "Suspend",
    done: "suspended",
    explain: "Stops new work in the branch. Its people can still view records but cannot create or change them.",
  },
  reactivate: {
    from: ["SUSPENDED"],
    to: "ACTIVE",
    permission: "branches.suspend",
    reasonRequired: false,
    label: "Reactivate",
    done: "reactivated",
    explain: "Lets the branch operate again.",
  },
  archive: {
    from: ["APPROVED", "ACTIVE", "SUSPENDED", "REJECTED"],
    to: "ARCHIVED",
    permission: "branches.suspend",
    reasonRequired: true,
    label: "Archive",
    done: "archived",
    explain: "Closes the branch for good. History is kept and its code can never be reused. People, students and staff must be moved first.",
  },
};

export const BRANCH_ACTIONS = Object.keys(TRANSITIONS) as BranchAction[];

/** Can the actor perform this action on a branch in this status? */
export function canTransition(access: Access, action: BranchAction, status: BranchStatus): boolean {
  const t = TRANSITIONS[action];
  return t.from.includes(status) && canEverywhere(access, t.permission);
}

/** Actions to offer for a branch, in a sensible order. */
export function availableActions(access: Access, status: BranchStatus): BranchAction[] {
  return BRANCH_ACTIONS.filter((a) => canTransition(access, a, status));
}

export const BRANCH_STATUS_LABEL: Record<BranchStatus, string> = {
  PENDING_APPROVAL: "Pending approval",
  APPROVED: "Approved",
  ACTIVE: "Active",
  SUSPENDED: "Suspended",
  REJECTED: "Rejected",
  ARCHIVED: "Archived",
};

/** Branch codes: 2–30 capitals, digits and dashes, e.g. "HGA-01". */
export const BRANCH_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{0,28}[A-Z0-9]$/;
