/**
 * Sync roles and permissions from src/modules/identity/rbac/catalog.ts into the database.
 *
 *   npm run db:seed                                   # sync the catalogue (safe to re-run)
 *   npm run db:seed -- --grant <username> <ROLE_CODE> # also give a user a role (bootstrap)
 *
 * INSTITUTION roles (e.g. SUPER_ADMIN) can only be granted to Main Center accounts.
 * Uses DATABASE_URL from .env.local.
 */
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

const { db } = await import("@/src/shared/db/client");
const { appUsers, roles, userRoles } = await import("@/src/shared/db/schema");
const { syncRbacCatalog } = await import("@/src/modules/identity/rbac/sync");
const { recordAudit } = await import("@/src/shared/audit/audit");
const { eq } = await import("drizzle-orm");

async function main() {
  const summary = await syncRbacCatalog();
  console.log(
    `Synced ${summary.permissions} permissions and ${summary.roles} roles ` +
      `(+${summary.grantsAdded} / -${summary.grantsRemoved} role permissions).`,
  );
  if (summary.removedPermissions.length) console.log(`Removed permissions: ${summary.removedPermissions.join(", ")}`);
  if (summary.orphanRoles.length) {
    console.warn(`Roles no longer in the catalogue but still assigned: ${summary.orphanRoles.join(", ")}`);
  }

  const i = process.argv.indexOf("--grant");
  if (i === -1) return;
  const username = process.argv[i + 1]?.trim().toLowerCase();
  const roleCode = process.argv[i + 2]?.trim().toUpperCase();
  if (!username || !roleCode) throw new Error("Usage: --grant <username> <ROLE_CODE>");

  const [user] = await db.select().from(appUsers).where(eq(appUsers.username, username)).limit(1);
  if (!user) throw new Error(`No user "${username}".`);
  const [role] = await db.select().from(roles).where(eq(roles.code, roleCode)).limit(1);
  if (!role) throw new Error(`No role "${roleCode}".`);
  if (role.scope === "INSTITUTION" && !user.isMainCenter) {
    throw new Error(`${role.name} is an institution role: "${username}" must be a Main Center account.`);
  }

  const inserted = await db.insert(userRoles).values({ userId: user.id, roleId: role.id }).onConflictDoNothing().returning();
  if (inserted.length === 0) {
    console.log(`"${username}" already has ${role.name}.`);
    return;
  }
  await recordAudit({
    action: "role.granted.cli",
    entityType: "app_user",
    entityId: user.id,
    metadata: { role: role.code },
  });
  console.log(`Granted ${role.name} to "${username}".`);
}

try {
  await main();
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
