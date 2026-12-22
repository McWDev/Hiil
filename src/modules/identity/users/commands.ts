import "server-only";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import * as z from "zod";
import { db } from "@/src/shared/db/client";
import { appUsers, branches, roles, sessions, userBranchScopes, userRoles } from "@/src/shared/db/schema";
import { recordAudit } from "@/src/shared/audit/audit";
import { ROLE_BY_CODE } from "@/src/modules/identity/rbac/catalog";
import { can, scopeFor, type Access } from "@/src/modules/identity/rbac/policy";
import {
  DENIAL_MESSAGES,
  canAssignBranch,
  canGrantRole,
  canManageMainCenterAccounts,
  canManageUser,
} from "@/src/modules/identity/rbac/delegation";
import { createInvitation, revokeOpenInvitations, type InvitationPurpose } from "./invitations";
import { ASSIGNABLE_BRANCH_STATUSES, canViewUser, loadUserRecord, type UserRecord, type UserStatus } from "./queries";

/**
 * User administration use cases (FUNCTIONAL_REQUIREMENTS §9, WORKFLOWS §8).
 * Every command re-checks permission, scope and delegation on the server inside
 * a transaction that locks the target account, and writes an audit event with
 * before/after values. Never trust role or branch choices sent by the browser.
 */

export type FieldErrors = Partial<Record<"username" | "fullName" | "email" | "roleCodes" | "branchIds", string[]>>;
export type CommandResult<T extends object = object> = ({ ok: true } & T) | { ok: false; error?: string; fieldErrors?: FieldErrors };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const NOT_FOUND = "This account does not exist or is outside your access.";
const NO_PERMISSION = "You do not have permission to do this.";

export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{1,38}[a-z0-9]$/;

const ProfileSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(USERNAME_PATTERN, { error: "Use 3–40 letters, numbers, dots, dashes or underscores." }),
  fullName: z.string().trim().min(2, { error: "Enter the person's full name." }).max(180, { error: "Too long." }),
  email: z
    .union([z.literal(""), z.email({ error: "Enter a valid email address." }).max(255)])
    .transform((v) => (v ? v.toLowerCase() : null)),
});

const unique = (values: readonly string[]) => [...new Set(values.map((v) => v.trim()).filter(Boolean))];

/** Branch ids that exist and can take people (approved, active or suspended). */
async function existingBranchIds(tx: Tx, ids: string[]): Promise<Set<string>> {
  const valid = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (valid.length === 0) return new Set();
  const rows = await tx
    .select({ id: branches.id })
    .from(branches)
    .where(and(inArray(branches.id, valid), inArray(branches.status, [...ASSIGNABLE_BRANCH_STATUSES])));
  return new Set(rows.map((r) => r.id));
}

async function roleIdsByCode(tx: Tx, codes: string[]): Promise<Map<string, string>> {
  if (codes.length === 0) return new Map();
  const rows = await tx.select({ id: roles.id, code: roles.code }).from(roles).where(inArray(roles.code, codes));
  return new Map(rows.map((r) => [r.code, r.id]));
}

const roleName = (code: string) => ROLE_BY_CODE.get(code)?.name ?? code;

/** Checks every role in `roleCodes` can be granted to `target`; returns messages for the ones that cannot. */
function roleProblems(access: Access, roleCodes: string[], target: { isMainCenter: boolean; branchIds: readonly string[] }) {
  return roleCodes
    .filter((code) => !canGrantRole(access, code, target))
    .map((code) => {
      const def = ROLE_BY_CODE.get(code);
      if (!def) return `Unknown role "${code}".`;
      if (def.scope === "INSTITUTION" && !target.isMainCenter) return `${def.name} is only for Main Center accounts.`;
      if (def.scope === "BRANCH" && target.branchIds.length === 0) return `${def.name} needs at least one branch.`;
      return `You are not allowed to assign ${def.name}${def.scope === "BRANCH" ? " in the chosen branches" : ""}.`;
    });
}

/** Locks the account row for the rest of the transaction and loads it with roles and branches. */
async function lockUser(tx: Tx, id: string): Promise<UserRecord | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await tx.select({ id: appUsers.id }).from(appUsers).where(eq(appUsers.id, id)).for("update");
  return row ? loadUserRecord(id, tx) : null;
}

/* ------------------------------------------------------------------ */
/* Create (invite)                                                    */
/* ------------------------------------------------------------------ */

export type CreateUserInput = {
  username: string;
  fullName: string;
  email: string;
  isMainCenter: boolean;
  roleCodes: string[];
  branchIds: string[];
};

export async function createUser(
  access: Access,
  input: CreateUserInput,
): Promise<CommandResult<{ userId: string; token: string; expiresAt: Date }>> {
  if (!can(access, "users.manage")) return fail(NO_PERMISSION);

  const parsed = ProfileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const { username, fullName, email } = parsed.data;
  const roleCodes = unique(input.roleCodes);
  const branchIds = unique(input.branchIds);
  const isMainCenter = input.isMainCenter;

  if (isMainCenter && !canManageMainCenterAccounts(access)) {
    return fail("Only Main Center administrators can create Main Center accounts.");
  }
  const usersScope = scopeFor(access, "users.manage");
  if (usersScope !== "all") {
    if (branchIds.length === 0) return { ok: false, fieldErrors: { branchIds: ["Choose at least one of your branches."] } };
    if (!branchIds.every((b) => usersScope.includes(b))) return fail("You can only add people to your own branches.");
  }
  if (!branchIds.every((b) => canAssignBranch(access, b))) {
    return { ok: false, fieldErrors: { branchIds: ["You cannot assign one of the chosen branches."] } };
  }
  const problems = roleProblems(access, roleCodes, { isMainCenter, branchIds });
  if (problems.length) return { ok: false, fieldErrors: { roleCodes: problems } };

  try {
    return await db.transaction(async (tx) => {
      const okBranches = await existingBranchIds(tx, branchIds);
      if (okBranches.size !== branchIds.length) {
        return { ok: false, fieldErrors: { branchIds: ["One of the chosen branches is not available."] } } as const;
      }
      const taken = await tx
        .select({ username: appUsers.username, email: appUsers.email })
        .from(appUsers)
        .where(email ? or(eq(appUsers.username, username), eq(appUsers.email, email)) : eq(appUsers.username, username));
      if (taken.length) {
        const fieldErrors: FieldErrors = {};
        if (taken.some((t) => t.username === username)) fieldErrors.username = ["This username is already taken."];
        if (email && taken.some((t) => t.email === email)) fieldErrors.email = ["This email is already used by another account."];
        return { ok: false, fieldErrors } as const;
      }

      const [user] = await tx
        .insert(appUsers)
        .values({ username, fullName, email, isMainCenter, status: "INVITED" })
        .returning({ id: appUsers.id });
      const roleIds = await roleIdsByCode(tx, roleCodes);
      if (roleCodes.length) {
        await tx.insert(userRoles).values(roleCodes.map((c) => ({ userId: user!.id, roleId: roleIds.get(c)!, grantedBy: access.user.id })));
      }
      if (branchIds.length) {
        await tx.insert(userBranchScopes).values(branchIds.map((branchId) => ({ userId: user!.id, branchId })));
      }
      const { token, expiresAt } = await createInvitation(tx, user!.id, "INVITE", access.user.id);
      await recordAudit(
        {
          action: "user.invited",
          entityType: "app_user",
          entityId: user!.id,
          actorUserId: access.user.id,
          metadata: { username, isMainCenter, roles: roleCodes, branches: branchIds },
        },
        tx,
      );
      return { ok: true, userId: user!.id, token, expiresAt } as const;
    });
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23505" || (e as { code?: string }).code === "23505") {
      return { ok: false, fieldErrors: { username: ["This username or email is already taken."] } };
    }
    throw e;
  }
}

/* ------------------------------------------------------------------ */
/* Roles and branches                                                 */
/* ------------------------------------------------------------------ */

export async function updateUserAccess(
  access: Access,
  userId: string,
  input: { roleCodes: string[]; branchIds: string[] },
): Promise<CommandResult<{ changed: boolean }>> {
  if (!can(access, "roles.assign")) return fail(NO_PERMISSION);
  const roleCodes = unique(input.roleCodes);
  const branchIds = unique(input.branchIds);

  return db.transaction(async (tx) => {
    const target = await lockUser(tx, userId);
    if (!target || !canViewUser(access, target)) return fail(NOT_FOUND);
    const decision = canManageUser(access, target, "roles.assign");
    if (!decision.ok) return fail(DENIAL_MESSAGES[decision.reason]);

    const added = branchIds.filter((b) => !target.branchIds.includes(b));
    const removed = target.branchIds.filter((b) => !branchIds.includes(b));
    if (![...added, ...removed].every((b) => canAssignBranch(access, b))) {
      return { ok: false, fieldErrors: { branchIds: ["You can only change branches you administer."] } } as const;
    }
    if (scopeFor(access, "roles.assign") !== "all" && branchIds.length === 0) {
      return { ok: false, fieldErrors: { branchIds: ["Keep at least one of your branches on this account."] } } as const;
    }
    if (added.length && (await existingBranchIds(tx, added)).size !== added.length) {
      return { ok: false, fieldErrors: { branchIds: ["One of the chosen branches is not available."] } } as const;
    }

    // The final set of roles must be grantable for the final set of branches.
    const problems = roleProblems(access, roleCodes, { isMainCenter: target.isMainCenter, branchIds });
    if (problems.length) return { ok: false, fieldErrors: { roleCodes: problems } } as const;

    const rolesAdded = roleCodes.filter((c) => !target.roleCodes.includes(c));
    const rolesRemoved = target.roleCodes.filter((c) => !roleCodes.includes(c));
    if (!added.length && !removed.length && !rolesAdded.length && !rolesRemoved.length) {
      return { ok: true, changed: false } as const;
    }

    const roleIds = await roleIdsByCode(tx, [...rolesAdded, ...rolesRemoved]);
    if (rolesRemoved.length) {
      await tx
        .delete(userRoles)
        .where(and(eq(userRoles.userId, userId), inArray(userRoles.roleId, rolesRemoved.map((c) => roleIds.get(c)!))));
    }
    if (rolesAdded.length) {
      await tx.insert(userRoles).values(rolesAdded.map((c) => ({ userId, roleId: roleIds.get(c)!, grantedBy: access.user.id })));
    }
    if (removed.length) {
      await tx.delete(userBranchScopes).where(and(eq(userBranchScopes.userId, userId), inArray(userBranchScopes.branchId, removed)));
    }
    if (added.length) {
      await tx.insert(userBranchScopes).values(added.map((branchId) => ({ userId, branchId })));
    }

    await recordAudit(
      {
        action: "user.access.changed",
        entityType: "app_user",
        entityId: userId,
        actorUserId: access.user.id,
        metadata: {
          before: { roles: target.roleCodes, branches: target.branchIds },
          after: { roles: roleCodes, branches: branchIds },
        },
      },
      tx,
    );
    return { ok: true, changed: true } as const;
  });
}

/* ------------------------------------------------------------------ */
/* Account status                                                     */
/* ------------------------------------------------------------------ */

export type StatusAction = "suspend" | "deactivate" | "reactivate";

const ALLOWED_FROM: Record<StatusAction, readonly UserStatus[]> = {
  suspend: ["ACTIVE"],
  deactivate: ["INVITED", "ACTIVE", "SUSPENDED"],
  reactivate: ["SUSPENDED", "DISABLED"],
};

export async function changeUserStatus(
  access: Access,
  userId: string,
  action: StatusAction,
  reason: string | null,
): Promise<CommandResult<{ status: UserStatus }>> {
  if (!can(access, "users.manage")) return fail(NO_PERMISSION);
  const note = reason?.trim().slice(0, 500) || null;

  return db.transaction(async (tx) => {
    const target = await lockUser(tx, userId);
    if (!target || !canViewUser(access, target)) return fail(NOT_FOUND);
    const decision = canManageUser(access, target, "users.manage");
    if (!decision.ok) return fail(DENIAL_MESSAGES[decision.reason]);
    if (!ALLOWED_FROM[action].includes(target.status)) {
      return fail(`An account that is ${target.status.toLowerCase()} cannot be ${action === "reactivate" ? "reactivated" : `${action}ed`}.`);
    }

    const next: UserStatus = action === "suspend" ? "SUSPENDED" : action === "deactivate" ? "DISABLED" : target.hasPassword ? "ACTIVE" : "INVITED";
    await tx
      .update(appUsers)
      .set({ status: next, failedLoginCount: 0, lockedUntil: null, updatedAt: sql`now()` })
      .where(eq(appUsers.id, userId));
    if (action !== "reactivate") {
      // Suspension takes effect immediately: end every session and cancel open links.
      await tx.update(sessions).set({ revokedAt: sql`now()` }).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
      await revokeOpenInvitations(tx, userId);
    }
    await recordAudit(
      {
        action: action === "suspend" ? "user.suspended" : action === "deactivate" ? "user.deactivated" : "user.reactivated",
        entityType: "app_user",
        entityId: userId,
        actorUserId: access.user.id,
        metadata: { from: target.status, to: next, reason: note },
      },
      tx,
    );
    return { ok: true, status: next } as const;
  });
}

/* ------------------------------------------------------------------ */
/* Sign-in links                                                      */
/* ------------------------------------------------------------------ */

export async function issueSignInLink(
  access: Access,
  userId: string,
): Promise<CommandResult<{ token: string; expiresAt: Date; purpose: InvitationPurpose }>> {
  if (!can(access, "users.manage")) return fail(NO_PERMISSION);

  return db.transaction(async (tx) => {
    const target = await lockUser(tx, userId);
    if (!target || !canViewUser(access, target)) return fail(NOT_FOUND);
    const decision = canManageUser(access, target, "users.manage");
    if (!decision.ok) return fail(DENIAL_MESSAGES[decision.reason]);
    const purpose: InvitationPurpose | null =
      target.status === "INVITED" ? "INVITE" : target.status === "ACTIVE" ? "RESET" : null;
    if (!purpose) return fail("Reactivate the account before issuing a sign-in link.");

    const { token, expiresAt } = await createInvitation(tx, userId, purpose, access.user.id);
    await recordAudit(
      {
        action: "user.invitation.issued",
        entityType: "app_user",
        entityId: userId,
        actorUserId: access.user.id,
        metadata: { purpose },
      },
      tx,
    );
    return { ok: true, token, expiresAt, purpose } as const;
  });
}

export { roleName };
