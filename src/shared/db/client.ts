import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * One connection pool per server process, reused across hot reloads in dev.
 * DATABASE_URL is Neon's *pooled* connection string. Never import this from client code.
 *
 * Neon suspends idle compute (~5 min) and drops its connections. To stay healthy:
 * - close our idle connections before Neon does (idleTimeoutMillis),
 * - fail fast instead of hanging on a dead socket (connection/query timeouts),
 * - handle errors on idle clients so a dropped socket never crashes the process.
 */
const globalForDb = globalThis as unknown as { pgPool?: Pool };

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  }
  const pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000, // allows for Neon cold start
    query_timeout: 30_000,
    keepAlive: true,
  });
  pool.on("error", (err) => {
    // An idle client lost its connection (e.g. Neon compute suspended). The pool
    // discards it and opens a fresh one on the next query.
    console.warn(`[db] idle connection error: ${err.message}`);
  });
  return pool;
}

const pool = globalForDb.pgPool ?? createPool();
if (process.env.NODE_ENV !== "production") globalForDb.pgPool = pool;

export const db = drizzle(pool, { schema });
export type Db = typeof db;
