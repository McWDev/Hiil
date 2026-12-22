import { config } from "dotenv";
import { afterAll, beforeAll } from "vitest";

config({ path: ".env.local", quiet: true });
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set: the db tests need .env.local");
}

// Roles and permissions come from the catalogue; make sure the database matches it.
beforeAll(async () => {
  const { syncRbacCatalog } = await import("@/src/modules/identity/rbac/sync");
  await syncRbacCatalog();
});

afterAll(async () => {
  const { db } = await import("@/src/shared/db/client");
  await db.$client.end();
});
