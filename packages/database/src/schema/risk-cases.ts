import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./auth";
import { analystQueue } from "./risk";

// Grouped C1 fraud cases: alerts that share an entity (payer, device,
// merchant or beneficiary) are investigated together. The pure grouping and
// priority model lives in `@repo/services` (`risk/cases/case-model.ts`) and
// correlates transitively, so one stolen device is one case even across many
// payers. Money is stored in minor units (integers, 1/100 DZD); `CaseGroup`
// uses the same unit, so `case.expectedLossMinor` maps 1:1 to
// `expectedLossMinor` here.
export const FRAUD_CASE_STATUSES = ["open", "in_review", "escalated", "closed"] as const;
export type FraudCaseStatus = (typeof FRAUD_CASE_STATUSES)[number];

export const FRAUD_CASE_ENTITY_KINDS = ["payer", "device", "merchant", "beneficiary"] as const;
export type FraudCaseEntityKind = (typeof FRAUD_CASE_ENTITY_KINDS)[number];

export const FRAUD_CASE_DISPOSITIONS = ["confirmed_fraud", "legitimate", "escalated"] as const;
export type FraudCaseDisposition = (typeof FRAUD_CASE_DISPOSITIONS)[number];

/** Compact per-payment reason persisted with a case item (model or rule). */
export type FraudCaseReasonSnapshot = {
  code: string;
  label: string;
  source: string;
  contribution: number;
};

export const fraudCases = pgTable(
  "fraud_cases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Deterministic `<entityKind>:<entityHash>` key (see caseIdFor). */
    caseKey: text("case_key").notNull(),
    entityKind: text("entity_kind").notNull(),
    /** Stable hash of the shared entity; never the raw identifier. */
    entityHash: text("entity_hash").notNull(),
    status: text("status").default("open").notNull(),
    /** Higher = more urgent (see casePriority). */
    priority: integer("priority").default(0).notNull(),
    /** Case expected loss in minor units (1/100 DZD); persists CaseGroup.expectedLossMinor directly. */
    expectedLossMinor: bigint("expected_loss_minor", { mode: "number" }).default(0).notNull(),
    itemCount: integer("item_count").default(0).notNull(),
    /** Age anchor: the oldest alert in the case (SLA is derived from it). */
    oldestFlaggedAt: timestamp("oldest_flagged_at", { withTimezone: true }),
    slaDueAt: timestamp("sla_due_at", { withTimezone: true }),
    assignedAnalystId: text("assigned_analyst_id").references(() => users.id, {
      onDelete: "set null",
    }),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    disposition: text("disposition"),
    /** Top reasons across the case, newest materialisation wins. */
    topReasons: jsonb("top_reasons").$type<FraudCaseReasonSnapshot[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("fraud_cases_case_key_uidx").on(table.caseKey),
    index("fraud_cases_status_priority_idx").on(table.status, table.priority),
    index("fraud_cases_sla_due_idx").on(table.slaDueAt),
    index("fraud_cases_entity_idx").on(table.entityHash),
    check(
      "fraud_cases_status_valid",
      sql`${table.status} in ('open','in_review','escalated','closed')`,
    ),
    check(
      "fraud_cases_entity_kind_valid",
      sql`${table.entityKind} in ('payer','device','merchant','beneficiary')`,
    ),
    check("fraud_cases_priority_non_negative", sql`${table.priority} >= 0`),
    check("fraud_cases_expected_loss_non_negative", sql`${table.expectedLossMinor} >= 0`),
    check("fraud_cases_item_count_non_negative", sql`${table.itemCount} >= 0`),
    check(
      "fraud_cases_disposition_valid",
      sql`${table.disposition} is null or ${table.disposition} in ('confirmed_fraud','legitimate','escalated')`,
    ),
  ],
);

export const fraudCaseItems = pgTable(
  "fraud_case_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    caseId: uuid("case_id")
      .notNull()
      .references(() => fraudCases.id, { onDelete: "cascade" }),
    queueId: uuid("queue_id")
      .notNull()
      .references(() => analystQueue.id, { onDelete: "cascade" }),
    /** Top-3 reasons for this payment (model contributions + rule codes). */
    topReasons: jsonb("top_reasons").$type<FraudCaseReasonSnapshot[]>().notNull().default([]),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // One alert belongs to exactly one case: re-clustering moves the link.
    uniqueIndex("fraud_case_items_queue_uidx").on(table.queueId),
    index("fraud_case_items_case_idx").on(table.caseId),
  ],
);

export type FraudCase = typeof fraudCases.$inferSelect;
export type NewFraudCase = typeof fraudCases.$inferInsert;
export type FraudCaseItem = typeof fraudCaseItems.$inferSelect;
export type NewFraudCaseItem = typeof fraudCaseItems.$inferInsert;
