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
 * 0 for legitimate, null for every censored disposition (escalated, pending,
 * reopened, expired). Simulated dispositions are censored too: the check
 * constraints reject any row where a simulated source carries a target or is
 * marked training-eligible, so a simulated outcome can never become a negative
 * (or positive) training label at the database level, not only in a pure
 * function.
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
    // Target/disposition consistency, with simulated outcomes always censored:
    // a simulated row can never carry a target nor be training-eligible.
    check(
      "fraud_label_store_target_consistent",
      sql`(
        (${table.source} = 'simulated' and ${table.target} is null and ${table.eligibleForTraining} = false) or
        (
          ${table.source} <> 'simulated' and (
            (${table.disposition} = 'confirmed_fraud' and ${table.target} = 1) or
            (${table.disposition} = 'legitimate' and ${table.target} = 0) or
            (${table.disposition} not in ('confirmed_fraud', 'legitimate') and ${table.target} is null)
          )
        )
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
        (${table.decidedAt} is not null and ${table.maturityAt} >= ${table.decidedAt})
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
    // ...and a maturity timestamp: a label can never be training-eligible before
    // its maturity window exists, independently of the service's pure rules.
    // The separate `maturity_after_decision` check anchors that timestamp to the
    // decision, and the maturity job only flips eligibility once it has elapsed.
    check(
      "fraud_label_store_eligible_requires_maturity",
      sql`(
        ${table.eligibleForTraining} = false or
        ${table.maturityAt} is not null
      )`,
    ),
  ],
);

/**
 * Secondary (double) review of a label: a sampled disposition is re-judged by
 * a second analyst, and both outcomes are kept so inter-rater agreement
 * (Cohen's kappa) can be measured without rewriting the original decision.
 * `round` allows a later re-review of the same label after a reopen.
 */
export const fraudLabelReviews = pgTable(
  "fraud_label_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    labelId: uuid("label_id")
      .notNull()
      .references(() => fraudLabelStore.id, { onDelete: "cascade" }),
    queueId: uuid("queue_id")
      .notNull()
      .references(() => analystQueue.id, { onDelete: "restrict" }),
    reviewerId: text("reviewer_id").references(() => users.id, { onDelete: "set null" }),
    round: integer("round").default(1).notNull(),
    /** First analyst's disposition, copied for an immutable pair. */
    firstDisposition: text("first_disposition").notNull(),
    /** Second analyst's independent disposition. */
    secondDisposition: text("second_disposition").notNull(),
    agreed: boolean("agreed").notNull(),
    sampledAt: timestamp("sampled_at", { withTimezone: true }).notNull().defaultNow(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("fraud_label_reviews_label_round_uidx").on(table.labelId, table.round),
    index("fraud_label_reviews_reviewer_reviewed_idx").on(table.reviewerId, table.reviewedAt),
    check("fraud_label_reviews_round_positive", sql`${table.round} >= 1`),
    check(
      "fraud_label_reviews_first_disposition_valid",
      sql`${table.firstDisposition} in ('confirmed_fraud', 'legitimate', 'escalated')`,
    ),
    check(
      "fraud_label_reviews_second_disposition_valid",
      sql`${table.secondDisposition} in ('confirmed_fraud', 'legitimate', 'escalated')`,
    ),
    check(
      "fraud_label_reviews_agreed_consistent",
      sql`${table.agreed} = (${table.firstDisposition} = ${table.secondDisposition})`,
    ),
  ],
);

export type FraudLabelStoreRow = typeof fraudLabelStore.$inferSelect;
export type NewFraudLabelStoreRow = typeof fraudLabelStore.$inferInsert;
export type FraudLabelReview = typeof fraudLabelReviews.$inferSelect;
export type NewFraudLabelReview = typeof fraudLabelReviews.$inferInsert;
