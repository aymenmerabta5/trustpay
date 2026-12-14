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

export const riskRules = pgTable(
  "risk_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    scope: text("scope").notNull(),
    condition: jsonb("condition").$type<Record<string, unknown>>().notNull().default({}),
    action: text("action").notNull(),
    scoreContribution: integer("score_contribution").default(0).notNull(),
    enabled: boolean("enabled").default(true).notNull(),
    priority: integer("priority").default(100).notNull(),
    createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("risk_rules_code_uidx").on(table.code),
    index("risk_rules_scope_enabled_idx").on(table.scope, table.enabled),
  ],
);

export type RiskRuleHit = {
  ruleCode: string;
  scoreContribution: number;
  decision?: string;
};

export const riskEvents = pgTable(
  "risk_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id"),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    ruleId: uuid("rule_id").references(() => riskRules.id, { onDelete: "set null" }),
    decision: text("decision").notNull(),
    score: integer("score").default(0).notNull(),
    ruleHits: jsonb("rule_hits").$type<RiskRuleHit[]>().notNull().default([]),
    reason: text("reason"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    labRunId: text("lab_run_id"),
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("risk_events_user_created_idx").on(table.userId, table.createdAt),
    index("risk_events_decision_created_idx").on(table.decision, table.createdAt),
    index("risk_events_subject_idx").on(table.subjectType, table.subjectId),
  ],
);
