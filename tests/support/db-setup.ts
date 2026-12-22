import { config } from "dotenv";
import { afterAll } from "vitest";

config({ path: ".env.local", quiet: true });
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set: the db tests need .env.local");
}

afterAll(async () => {
  const { db } = await import("@/src/shared/db/client");
  await db.$client.end();
});
