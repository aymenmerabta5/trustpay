import {
  doublePrecision,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * C1 fraud monitoring tables: the serving-artifact registry, periodic drift
 * snapshots and the champion/challenger shadow decision log. Kept separate
 * from `risk.ts` so monitoring can evolve without touching the assessment
 * tables; `assessmentId` is a soft reference to `fraud_assessments.id`.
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
    status: text("status").notNull().default("candidate"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("fraud_model_registry_artifact_hash_uidx").on(table.artifactHash),
    index("fraud_model_registry_status_idx").on(table.status),
  ],
);

export const fraudDriftSnapshots = pgTable(
  "fraud_drift_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    windowEnd: timestamp("window_end", { withTimezone: true }).notNull(),
    featureReports: jsonb("feature_reports")
      .$type<FraudFeatureDriftReport[]>()
      .notNull()
      .default([]),
    scorePsi: doublePrecision("score_psi").notNull(),
    calibrationEce: doublePrecision("calibration_ece").notNull(),
    reviewRate: doublePrecision("review_rate").notNull(),
    status: text("status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("fraud_drift_snapshots_captured_idx").on(table.capturedAt)],
);

export const fraudShadowDecisions = pgTable(
  "fraud_shadow_decisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    assessmentId: uuid("assessment_id"),
    modelVersion: text("model_version").notNull(),
    championDecision: text("champion_decision").notNull(),
    challengerDecision: text("challenger_decision").notNull(),
    championScore: doublePrecision("champion_score").notNull(),
    challengerScore: doublePrecision("challenger_score").notNull(),
    featuresHash: text("features_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("fraud_shadow_decisions_model_created_idx").on(table.modelVersion, table.createdAt),
  ],
);
