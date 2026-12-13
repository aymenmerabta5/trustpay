import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { organizations, teams, users } from "./auth";

export const harnessAgentSessions = pgTable(
  "harness_agent_sessions",
  {
    harnessSessionId: text("harness_session_id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade",
    }),
    teamId: text("team_id").references(() => teams.id, { onDelete: "cascade" }),
    // Retain the non-secret Better Auth session id for audit even after that
    // login session is revoked or deleted. It is deliberately not a foreign
    // key: logout must never be blocked by durable agent history.
    createdByAuthSessionId: text("created_by_auth_session_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
  },
  (table) => [
    index("harness_agent_sessions_owner_idx").on(table.userId, table.organizationId, table.teamId),
    index("harness_agent_sessions_auth_session_idx").on(table.createdByAuthSessionId),
    index("harness_agent_sessions_retired_idx").on(table.retiredAt),
  ],
);

/**
 * Latest Harness-authored event per durable session. Its clock is exclusively
 * Harness's event clock, so callback replay ordering never compares app and Harness
 * wall clocks. It may precede the application ownership claim.
 */
export const harnessAgentRuntimeSessions = pgTable("harness_agent_runtime_sessions", {
  harnessSessionId: text("harness_session_id").primaryKey(),
  lastEventId: text("last_event_id").notNull(),
  lastEventAt: timestamp("last_event_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

/**
 * Append-only replay fence for lifecycle callbacks and authenticated tail
 * reconciliation. Event ids, rather than cross-process wall clocks, decide
 * whether one durable Harness event has already been applied.
 */
export const harnessAgentRuntimeEvents = pgTable(
  "harness_agent_runtime_events",
  {
    eventId: text("event_id").primaryKey(),
    harnessSessionId: text("harness_session_id").notNull(),
    eventType: text("event_type").notNull(),
    eventAt: timestamp("event_at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("harness_agent_runtime_events_session_idx").on(table.harnessSessionId, table.receivedAt),
  ],
);

/**
 * Durable admission leases bound successful paid operations per actor across
 * processes. Expired rows are pruned opportunistically by the adapter.
 */
export const harnessAgentAdmissions = pgTable(
  "harness_agent_admissions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade",
    }),
    teamId: text("team_id").references(() => teams.id, { onDelete: "cascade" }),
    harnessSessionId: text("harness_session_id"),
    operation: text("operation").$type<"create" | "follow" | "compact">().notNull(),
    plan: text("plan").$type<"pro" | "sponsored">().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    lastRuntimeEventId: text("last_runtime_event_id"),
    lastRuntimeEventAt: timestamp("last_runtime_event_at", { withTimezone: true }),
  },
  (table) => [
    index("harness_agent_admissions_user_created_idx").on(table.userId, table.createdAt),
    index("harness_agent_admissions_user_expiry_idx").on(table.userId, table.expiresAt),
    index("harness_agent_admissions_user_session_idx").on(table.userId, table.harnessSessionId),
    index("harness_agent_admissions_session_created_idx").on(
      table.harnessSessionId,
      table.createdAt,
    ),
  ],
);
