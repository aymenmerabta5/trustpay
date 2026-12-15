import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./auth";
import { analystQueue, fraudAssessments } from "./risk";

/**
 * C1 fraud label store: the current training label of an analyst-queue item
 * (see docs/trustpay/FRAUD-DETECTION.md and
 * tooling/data_collecting/data/docs/ANALYST_QUEUE.md).
 *
 * Invariant: one label per queue item, enforced by the unique index on
 * `queue_id`. History is not lost - it stays in the append-only
 * `analyst_decisions` log; this table is the materialised current state.
 *
 * `target` mirrors the pure `labelToTarget` mapping: 1 for confirmed_fraud,
 * 0 for legitimate, null for every censored disposition. The check constraint
 * rejects any row where the target disagrees with the disposition, so a
 * censored label can never be stored as a negative.
 */
export const fraudLabelStore = pgTable(
  "fraud_label_store",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    queueId: uuid("queue_id")
      .notNull()
      .references(() => analystQueue.id, { onDelete: "restrict" }),
    assessmentId: uuid("assessment_id").references(() => fraudAssessments.id, {
      onDelete: "set null",
    }),
    disposition: text("disposition").notNull(),
    source: text("source").notNull(),
    analystId: text("analyst_id").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    /** `decided_at + maturity window`, when the label becomes trainable. */
    maturityAt: timestamp("maturity_at", { withTimezone: true }),
    eligibleForTraining: boolean("eligible_for_training").default(false).notNull(),
    target: integer("target"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("fraud_label_store_queue_uidx").on(table.queueId),
    index("fraud_label_store_disposition_decided_idx").on(table.disposition, table.decidedAt),
    index("fraud_label_store_eligible_idx").on(table.eligibleForTraining),
    check(
      "fraud_label_store_target_consistent",
      sql`(
        (${table.disposition} = 'confirmed_fraud' and ${table.target} = 1) or
        (${table.disposition} = 'legitimate' and ${table.target} = 0) or
        (${table.disposition} not in ('confirmed_fraud', 'legitimate') and ${table.target} is null)
      )`,
    ),
    // Mirrors the LabelDisposition union in the pure label-governance module.
    check(
      "fraud_label_store_disposition_valid",
      sql`${table.disposition} in ('confirmed_fraud', 'legitimate', 'escalated', 'pending', 'reopened', 'expired')`,
    ),
    // Mirrors the LabelSource union in the pure label-governance module.
    check(
      "fraud_label_store_source_valid",
      sql`${table.source} in ('analyst', 'simulated', 'imported_external')`,
    ),
    // A label can never mature before the decision that anchors the window.
    check(
      "fraud_label_store_maturity_after_decision",
      sql`(
        ${table.maturityAt} is null or
        ${table.decidedAt} is null or
        ${table.maturityAt} >= ${table.decidedAt}
      )`,
    ),
    // Training eligibility requires a target; censored labels are never eligible.
    check(
      "fraud_label_store_eligible_requires_target",
      sql`(
        ${table.eligibleForTraining} = false or
        ${table.target} is not null
      )`,
    ),
  ],
);
