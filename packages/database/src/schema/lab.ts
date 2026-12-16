import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth";

export const labRuns = pgTable(
  "lab_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    scenario: text("scenario").notNull(),
    status: text("status").default("queued").notNull(),
    initiatedByUserId: text("initiated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    targetUserId: text("target_user_id").references(() => users.id, { onDelete: "set null" }),
    config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
    outcome: jsonb("outcome").$type<Record<string, unknown>>(),
    defenseSummary: jsonb("defense_summary").$type<Record<string, unknown>>(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("lab_runs_user_created_idx").on(table.userId, table.createdAt),
    index("lab_runs_scenario_status_idx").on(table.scenario, table.status),
  ],
);

export const labRunEvents = pgTable(
  "lab_run_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    labRunId: uuid("lab_run_id")
      .notNull()
      .references(() => labRuns.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    message: text("message").notNull(),
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("lab_run_events_run_created_idx").on(table.labRunId, table.createdAt)],
);

export const labDefenseSettings = pgTable(
  "lab_defense_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    scenario: text("scenario").notNull(),
    defenseEnabled: boolean("defense_enabled").default(true).notNull(),
    challengeThreshold: integer("challenge_threshold"),
    holdThreshold: integer("hold_threshold"),
    config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("lab_defense_user_scenario_uidx").on(table.userId, table.scenario)],
);

/**
 * Persisted Tier 0 -> Tier 4 showcase reports produced by `/admin/lab`.
 * `result` stores the structured report (live lab evidence for Tier 0/1,
 * simulated contract replays for Tier 2/3/4, notification receipts). The
 * payload is validated by the API output schema, so no free-form metadata
 * escapes the lab boundary.
 */
export const labTierShowcases = pgTable(
  "lab_tier_showcases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetUserId: text("target_user_id").references(() => users.id, { onDelete: "set null" }),
    status: text("status").default("running").notNull(),
    result: jsonb("result").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("lab_tier_showcases_created_idx").on(table.createdAt, table.id),
    index("lab_tier_showcases_user_created_idx").on(table.userId, table.createdAt),
  ],
);
