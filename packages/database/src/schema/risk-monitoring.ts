import {
  bigint,
  boolean,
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
} from "drizzle-orm/pg-core";
import { users } from "./auth";

/**
 * C1 fraud monitoring and governance tables.
 *
 * This module owns the serving-artifact registry, drift snapshots + alerts, the
 * champion/challenger shadow decision log, the versioned threshold and rule-set
 * records stamped on every decision, the append-only decision-input audit chain
 * and the fail-safe event log. `assessmentId` is a soft reference to
 * `fraud_assessments.id` so monitoring can evolve without touching the
 * assessment table; every other relation is a real foreign key.
 */

/** Review/block thresholds shipped with a model artifact. */
export type FraudModelThresholds = Record<string, number>;

/** One feature row of a drift snapshot (mirrors the services drift report). */
export interface FraudFeatureDriftReport {
  feature: string;
  psi: number;
  ks: number;
  status: string;
  expectedCount: number;
  actualCount: number;
}

/** One dispatched drift alert row. */
export interface FraudDriftAlertRecord {
  metric: string;
  level: "watch" | "alert";
  value: number;
  threshold: number;
  message: string;
}

/** Registry lifecycle: candidate -> challenger -> champion -> previous -> retired. */
export type FraudModelStatus = "candidate" | "challenger" | "champion" | "previous" | "retired";

export const fraudModelRegistry = pgTable(
  "fraud_model_registry",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    modelName: text("model_name").notNull(),
    modelVersion: text("model_version").notNull(),
    artifactHash: text("artifact_hash").notNull(),
    thresholds: jsonb("thresholds").$type<FraudModelThresholds>().notNull().default({}),
    trainedAt: timestamp("trained_at", { withTimezone: true }),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    status: text("status").$type<FraudModelStatus>().notNull().default("candidate"),
    /** Version this release replaced; rollback moves the pointer back to it. */
    promotedFrom: text("promoted_from"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("fraud_model_registry_artifact_hash_uidx").on(table.artifactHash),
    uniqueIndex("fraud_model_registry_model_version_uidx").on(table.modelName, table.modelVersion),
    index("fraud_model_registry_status_idx").on(table.status),
  ],
);

/** Immutable content-addressed threshold policy. `version` is a content hash. */
export const riskThresholdVersions = pgTable(
  "risk_threshold_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    version: text("version").notNull(),
    modelName: text("model_name").notNull(),
    modelVersion: text("model_version").notNull(),
    review: doublePrecision("review").notNull(),
    block: doublePrecision("block").notNull(),
    /** Extra policy numbers (amount bands, cost matrix) bound into the hash. */
    policy: jsonb("policy").$type<Record<string, number>>().notNull().default({}),
    status: text("status").notNull().default("active"),
    createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("risk_threshold_versions_version_uidx").on(table.version),
    index("risk_threshold_versions_status_idx").on(table.status),
  ],
);

/** Immutable content-addressed rule-set policy. `version` is a content hash. */
export const riskRuleSetVersions = pgTable(
  "risk_rule_set_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    version: text("version").notNull(),
    contentHash: text("content_hash").notNull(),
    ruleCount: integer("rule_count").notNull().default(0),
    enabledCount: integer("enabled_count").notNull().default(0),
    enforcedCount: integer("enforced_count").notNull().default(0),
    /** Canonical rule snapshot (code, version, status, action, priority, condition). */
    rules: jsonb("rules").$type<Record<string, unknown>[]>().notNull().default([]),
    status: text("status").notNull().default("active"),
    createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("risk_rule_set_versions_version_uidx").on(table.version),
    index("risk_rule_set_versions_status_idx").on(table.status),
  ],
);

export const fraudDriftSnapshots = pgTable(
  "fraud_drift_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    windowEnd: timestamp("window_end", { withTimezone: true }).notNull(),
    windowMinutes: integer("window_minutes").notNull().default(1440),
    modelVersion: text("model_version"),
    assessmentCount: integer("assessment_count").notNull().default(0),
    featureReports: jsonb("feature_reports")
      .$type<FraudFeatureDriftReport[]>()
      .notNull()
      .default([]),
    scorePsi: doublePrecision("score_psi").notNull(),
    scoreKs: doublePrecision("score_ks").notNull().default(0),
    calibrationEce: doublePrecision("calibration_ece").notNull(),
    calibrationBrier: doublePrecision("calibration_brier").notNull().default(0),
    /** Share of assessments that were not approved (review + block + step-up). */
    reviewRate: doublePrecision("review_rate").notNull(),
    reviewRateBaseline: doublePrecision("review_rate_baseline").notNull().default(0),
    reviewRateDrift: doublePrecision("review_rate_drift").notNull().default(0),
    status: text("status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("fraud_drift_snapshots_captured_idx").on(table.capturedAt),
    index("fraud_drift_snapshots_status_idx").on(table.status, table.capturedAt),
  ],
);

/** Alerts dispatched by the drift job; acknowledged by an administrator. */
export const fraudDriftAlerts = pgTable(
  "fraud_drift_alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    snapshotId: uuid("snapshot_id")
      .notNull()
      .references(() => fraudDriftSnapshots.id, { onDelete: "cascade" }),
    metric: text("metric").notNull(),
    level: text("level").$type<"watch" | "alert">().notNull(),
    value: doublePrecision("value").notNull(),
    threshold: doublePrecision("threshold").notNull(),
    message: text("message").notNull(),
    dispatchedAt: timestamp("dispatched_at", { withTimezone: true }).notNull().defaultNow(),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    acknowledgedBy: text("acknowledged_by").references(() => users.id, { onDelete: "set null" }),
  },
  (table) => [
    index("fraud_drift_alerts_snapshot_idx").on(table.snapshotId),
    index("fraud_drift_alerts_open_idx").on(table.acknowledgedAt, table.dispatchedAt),
  ],
);

/**
 * Shadow decision log: BOTH model versions are recorded. The champion's
 * decision is the one that was served; the challenger only observes.
 */
export const fraudShadowDecisions = pgTable(
  "fraud_shadow_decisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    assessmentId: uuid("assessment_id"),
    championModelVersion: text("champion_model_version").notNull(),
    challengerModelVersion: text("challenger_model_version").notNull(),
    championThresholds: jsonb("champion_thresholds").$type<FraudModelThresholds>().notNull(),
    challengerThresholds: jsonb("challenger_thresholds").$type<FraudModelThresholds>().notNull(),
    championDecision: text("champion_decision").notNull(),
    challengerDecision: text("challenger_decision").notNull(),
    championScore: doublePrecision("champion_score").notNull(),
    challengerScore: doublePrecision("challenger_score").notNull(),
    featuresHash: text("features_hash").notNull(),
    /** Deterministic sampling draw in [0, 1) that admitted this shadow row. */
    sampleDraw: doublePrecision("sample_draw").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("fraud_shadow_decisions_challenger_created_idx").on(
      table.challengerModelVersion,
      table.createdAt,
    ),
    index("fraud_shadow_decisions_champion_created_idx").on(
      table.championModelVersion,
      table.createdAt,
    ),
    index("fraud_shadow_decisions_assessment_idx").on(table.assessmentId),
  ],
);

/**
 * Append-only chain of decision INPUTS (not analyst actions): one row per
 * scored payment, hashed over the exact policy inputs that produced it.
 * Database triggers reject UPDATE/DELETE (see the generated migration).
 */
export const fraudDecisionAudit = pgTable(
  "fraud_decision_audit",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    assessmentId: uuid("assessment_id").notNull(),
    subjectId: text("subject_id"),
    actorUserId: text("actor_user_id"),
    decision: text("decision").notNull(),
    action: text("action"),
    championModelVersion: text("champion_model_version").notNull(),
    challengerModelVersion: text("challenger_model_version"),
    thresholdVersion: text("threshold_version").notNull(),
    ruleSetVersion: text("rule_set_version").notNull(),
    featureVectorHash: text("feature_vector_hash").notNull(),
    aggregateHash: text("aggregate_hash"),
    score: doublePrecision("score").notNull(),
    expectedLossMinor: bigint("expected_loss_minor", { mode: "number" }),
    expectedFraudLossMinor: bigint("expected_fraud_loss_minor", { mode: "number" }),
    decisionAt: timestamp("decision_at", { withTimezone: true }).notNull(),
    inputHash: text("input_hash").notNull(),
    prevHash: text("prev_hash"),
    entryHash: text("entry_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("fraud_decision_audit_assessment_idx").on(table.assessmentId),
    index("fraud_decision_audit_created_idx").on(table.createdAt),
  ],
);

/**
 * Fail-safe event log: every degraded risk decision is recorded, whatever its
 * final decision, so a bounded fail-open can always be reconstructed.
 */
export const riskFailsafeEvents = pgTable(
  "risk_failsafe_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorUserId: text("actor_user_id"),
    action: text("action").notNull(),
    currency: varchar("currency", { length: 3 }),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull().default(0),
    mode: text("mode").notNull(),
    reason: text("reason").notNull(),
    decision: text("decision").notNull(),
    breakerState: text("breaker_state"),
    latencyMs: integer("latency_ms").notNull().default(0),
    p99Ms: doublePrecision("p99_ms"),
    timedOut: boolean("timed_out").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("risk_failsafe_events_created_idx").on(table.createdAt),
    index("risk_failsafe_events_mode_created_idx").on(table.mode, table.createdAt),
  ],
);
