import { createHash } from "node:crypto";
import {
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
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

/**
 * C1 fraud detection: one row per QR-payment model assessment (the detector's
 * decision log). A review/block assessment also creates an `analyst_queue`
 * row; the queue's dispositions never write back here or into `is_fraud`.
 */
export type FraudReasonSnapshot = {
  code: string;
  label: string;
  detail: string;
  source: string;
};

/** Expected cost of every action, in minor units (centimes / DZD). */
export type FraudCostBreakdown = {
  approve: number;
  review: number;
  challenge: number;
  hold: number;
  block: number;
};

export const fraudAssessments = pgTable(
  "fraud_assessments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    environment: text("environment").notNull().default("sandbox"),
    subjectType: text("subject_type").notNull().default("qr_payment"),
    subjectId: text("subject_id"),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    merchantId: text("merchant_id"),
    deviceId: text("device_id"),
    ipAddress: text("ip_address"),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
    decision: text("decision").notNull(),
    modelDecision: text("model_decision").notNull(),
    ruleDecision: text("rule_decision").notNull(),
    score: doublePrecision("score").notNull(),
    reviewThreshold: doublePrecision("review_threshold").notNull(),
    blockThreshold: doublePrecision("block_threshold").notNull(),
    /** Cost-sensitive action: approve / review / challenge / hold / block. */
    action: text("action"),
    amountBand: text("amount_band"),
    expectedLossMinor: bigint("expected_loss_minor", { mode: "number" }),
    expectedFraudLossMinor: bigint("expected_fraud_loss_minor", { mode: "number" }),
    costBreakdown: jsonb("cost_breakdown").$type<FraudCostBreakdown>(),
    reasonCodes: jsonb("reason_codes").$type<FraudReasonSnapshot[]>().notNull().default([]),
    explanations: jsonb("explanations").$type<string[]>().notNull().default([]),
    modelName: text("model_name").notNull(),
    modelVersion: text("model_version").notNull(),
    features: jsonb("features").$type<Record<string, number | string>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("fraud_assessments_created_idx").on(table.createdAt),
    index("fraud_assessments_decision_created_idx").on(table.decision, table.createdAt),
    index("fraud_assessments_actor_idx").on(table.actorUserId, table.createdAt),
  ],
);

/**
 * C1 analyst queue (see tooling/data_collecting/data/docs/ANALYST_QUEUE.md).
 * `finalLabel` is the analyst outcome and is deliberately separate from any
 * dataset ground-truth label.
 */
export const analystQueue = pgTable(
  "analyst_queue",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    assessmentId: uuid("assessment_id").references(() => fraudAssessments.id, {
      onDelete: "set null",
    }),
    txnId: text("txn_id").notNull(),
    environment: text("environment").notNull().default("sandbox"),
    flaggedAt: timestamp("flagged_at", { withTimezone: true }).notNull().defaultNow(),
    flaggedBy: text("flagged_by").notNull().default("model"),
    modelName: text("model_name"),
    modelVersion: text("model_version"),
    score: doublePrecision("score"),
    decision: text("decision").notNull(),
    /** Cost-sensitive action recommended by the detector (see fraud_assessments). */
    recommendedAction: text("recommended_action"),
    amountBand: text("amount_band"),
    expectedLossMinor: bigint("expected_loss_minor", { mode: "number" }),
    thresholdReview: doublePrecision("threshold_review"),
    thresholdBlock: doublePrecision("threshold_block"),
    reasonCodes: jsonb("reason_codes").$type<string[]>().notNull().default([]),
    priority: integer("priority").notNull().default(3),
    status: text("status").notNull().default("pending"),
    assignedAnalystId: text("assigned_analyst_id").references(() => users.id, {
      onDelete: "set null",
    }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }),
    slaDueAt: timestamp("sla_due_at", { withTimezone: true }),
    disposition: text("disposition"),
    dispositionSource: text("disposition_source"),
    analystId: text("analyst_id").references(() => users.id, { onDelete: "set null" }),
    dispositionReasonCodes: jsonb("disposition_reason_codes").$type<string[]>(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    finalLabel: integer("final_label"),
    notes: text("notes"),
    evidenceRefs: jsonb("evidence_refs").$type<Record<string, unknown>>(),
    supersededByQueueId: uuid("superseded_by_queue_id").references(
      (): AnyPgColumn => analystQueue.id,
      { onDelete: "set null" },
    ),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("analyst_queue_open_txn_uidx")
      .on(table.txnId)
      .where(sql`${table.status} in ('pending','in_review','escalated')`),
    index("analyst_queue_status_flagged_idx").on(table.status, table.flaggedAt),
    index("analyst_queue_disposition_idx").on(table.disposition, table.decidedAt),
    check(
      "analyst_queue_final_label_consistent",
      sql`(
        (${table.disposition} = 'confirmed_fraud' and ${table.finalLabel} = 1) or
        (${table.disposition} = 'legitimate' and ${table.finalLabel} = 0) or
        (${table.disposition} = 'escalated' and ${table.finalLabel} is null) or
        (${table.disposition} is null and ${table.finalLabel} is null)
      )`,
    ),
    check(
      "analyst_queue_source_consistent",
      sql`(
        (${table.dispositionSource} = 'analyst' and ${table.analystId} is not null and ${table.decidedAt} is not null) or
        (${table.dispositionSource} = 'simulated' and ${table.analystId} is null) or
        (${table.dispositionSource} = 'imported_external') or
        (${table.dispositionSource} is null and ${table.disposition} is null)
      )`,
    ),
  ],
);

/** Append-only C1 decision log; hashed so tampering with history is detectable. */
export const analystDecisions = pgTable(
  "analyst_decisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    queueId: uuid("queue_id")
      .notNull()
      .references(() => analystQueue.id, { onDelete: "restrict" }),
    txnId: text("txn_id").notNull(),
    actorType: text("actor_type").notNull(),
    actorId: text("actor_id").notNull(),
    action: text("action").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    dispositionBefore: text("disposition_before"),
    dispositionAfter: text("disposition_after"),
    reasonCodes: jsonb("reason_codes").$type<string[]>(),
    scoreSnapshot: doublePrecision("score_snapshot"),
    notes: text("notes"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    requestId: text("request_id"),
    prevHash: text("prev_hash"),
    entryHash: text("entry_hash"),
  },
  (table) => [
    index("analyst_decisions_queue_idx").on(table.queueId, table.occurredAt),
    index("analyst_decisions_txn_idx").on(table.txnId, table.occurredAt),
  ],
);

// ---------------------------------------------------------------------------
// Decision-log hash chain (pure, shared by the fraud service and the seed).
//
// The payload is the canonical tamper-evidence format of `analyst_decisions`:
// every hashed column is included, `occurredAt` is ISO-8601, and keys are
// sorted so the service and the seed produce byte-identical input.
// ---------------------------------------------------------------------------

export interface DecisionChainEntry {
  id: string;
  prevHash: string | null;
  queueId: string;
  txnId: string;
  actorType: string;
  actorId: string;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  dispositionBefore: string | null;
  dispositionAfter: string | null;
  reasonCodes: string[] | null;
  scoreSnapshot: number | null;
  notes: string | null;
  requestId: string | null;
  occurredAt: Date;
}

export interface DecisionChainRecord extends DecisionChainEntry {
  entryHash: string | null;
}

export type DecisionChainViolation = "prev_hash" | "entry_hash";

export interface DecisionChainVerification {
  valid: boolean;
  /** Index (in occurredAt,id order) of the first invalid entry, if any. */
  index: number | null;
  entryId: string | null;
  violation: DecisionChainViolation | null;
}

/** JSON with sorted keys: the exact bytes that are hashed. */
export function stableDecisionPayload(parts: Readonly<Record<string, unknown>>): string {
  return JSON.stringify(parts, Object.keys(parts).sort());
}

export function decisionEntryPayload(entry: DecisionChainEntry): Record<string, unknown> {
  return {
    id: entry.id,
    prevHash: entry.prevHash,
    queueId: entry.queueId,
    txnId: entry.txnId,
    actorType: entry.actorType,
    actorId: entry.actorId,
    action: entry.action,
    fromStatus: entry.fromStatus,
    toStatus: entry.toStatus,
    dispositionBefore: entry.dispositionBefore,
    dispositionAfter: entry.dispositionAfter,
    reasonCodes: entry.reasonCodes,
    scoreSnapshot: entry.scoreSnapshot,
    notes: entry.notes,
    requestId: entry.requestId,
    occurredAt: entry.occurredAt.toISOString(),
  };
}

export function hashDecisionEntry(entry: DecisionChainEntry): string {
  return createHash("sha256")
    .update(stableDecisionPayload(decisionEntryPayload(entry)))
    .digest("hex");
}

/** Canonical chain order: occurredAt ascending, then id ascending. */
export function compareDecisionChainEntries(
  a: Pick<DecisionChainEntry, "id" | "occurredAt">,
  b: Pick<DecisionChainEntry, "id" | "occurredAt">,
): number {
  const byTime = a.occurredAt.getTime() - b.occurredAt.getTime();
  if (byTime !== 0) return byTime;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Recompute the chain in (occurredAt,id) order and report the first violation:
 * a broken `prevHash` link or an `entryHash` that does not match the payload.
 * A slice that starts mid-chain is accepted (its first prevHash is not checked),
 * so a single queue's history can be verified too.
 */
export function verifyDecisionChain(
  entries: readonly DecisionChainRecord[],
): DecisionChainVerification {
  const ordered = [...entries].sort(compareDecisionChainEntries);
  for (const [index, entry] of ordered.entries()) {
    const previous = index > 0 ? ordered[index - 1] : null;
    if (previous && entry.prevHash !== previous.entryHash) {
      return { valid: false, index, entryId: entry.id, violation: "prev_hash" };
    }
    if (!entry.entryHash || entry.entryHash !== hashDecisionEntry(entry)) {
      return { valid: false, index, entryId: entry.id, violation: "entry_hash" };
    }
  }
  return { valid: true, index: null, entryId: null, violation: null };
}
