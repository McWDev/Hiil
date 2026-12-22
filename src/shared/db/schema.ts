import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

/**
 * Application users (docs/DATABASE_SCHEMA.md → app_users).
 * Login uses username + password; the password is stored only as an Argon2id hash.
 */
export const userStatuses = ["INVITED", "ACTIVE", "SUSPENDED", "DISABLED"] as const;
export type UserStatus = (typeof userStatuses)[number];

export const appUsers = pgTable(
  "app_users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 255 }).unique(),
    username: varchar("username", { length: 80 }).notNull().unique(),
    passwordHash: text("password_hash"),
    fullName: varchar("full_name", { length: 180 }).notNull(),
    status: varchar("status", { length: 20, enum: userStatuses })
      .notNull()
      .default("INVITED"),
    isMainCenter: boolean("is_main_center").notNull().default(false),
    // Brute-force protection (docs/RBAC_SECURITY.md §5).
    failedLoginCount: integer("failed_login_count").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "app_users_status_check",
      sql`${t.status} IN ('INVITED','ACTIVE','SUSPENDED','DISABLED')`,
    ),
  ],
);

/**
 * Server-side sessions. The browser cookie holds a random token;
 * only its SHA-256 hash is stored here, so a database leak does not leak sessions.
 */
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => appUsers.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ipAddress: varchar("ip_address", { length: 64 }),
    userAgent: text("user_agent"),
  },
  (t) => [
    index("idx_sessions_user").on(t.userId),
    index("idx_sessions_expires").on(t.expiresAt),
  ],
);

/** Audit log (docs/RBAC_SECURITY.md §8). Login success/failure and logout are recorded here. */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorUserId: uuid("actor_user_id").references(() => appUsers.id),
    branchId: uuid("branch_id"), // FK to branches added when the branches module lands
    action: varchar("action", { length: 120 }).notNull(),
    entityType: varchar("entity_type", { length: 100 }).notNull(),
    entityId: uuid("entity_id"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    requestId: varchar("request_id", { length: 100 }),
    metadata: jsonb("metadata").notNull().default({}),
  },
  (t) => [
    index("idx_audit_entity_time").on(t.entityType, t.entityId, t.occurredAt.desc()),
    // Login rate limiting looks up recent failures by action + time.
    index("idx_audit_action_time").on(t.action, t.occurredAt.desc()),
  ],
);

export type AppUser = typeof appUsers.$inferSelect;
export type Session = typeof sessions.$inferSelect;
