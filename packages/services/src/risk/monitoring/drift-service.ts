import "server-only";

import { and, asc, desc, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import {
  analystQueue,
  db as defaultDb,
  fraudAssessments,
  fraudDriftAlerts,
  fraudDriftSnapshots,
  riskFailsafeEvents,
  type FraudFeatureDriftReport,
} from "@repo/database";
import type { RiskActor } from "../../ledger/contracts";
import { createNotificationServiceForRequest } from "../../application/composition/notifications";
import { RiskError } from "../errors";
import { createAdminDriftNotifier, type MonitoringNotificationPublisher } from "./alert-notifier";
import { runAuditChainVerification, type AuditChainVerificationRun } from "./chain-verification";
import {
  DEFAULT_DRIFT_THRESHOLDS,
  calibrationDrift,
  evaluateFeatureDrift,
  reviewRateDrift,
  scoreDistributionDrift,
  worstDriftStatus,
  type DriftStatus,
  type DriftThresholds,
} from "./drift";

type Database = typeof defaultDb;
type SnapshotRow = typeof fraudDriftSnapshots.$inferSelect;
type AlertRow = typeof fraudDriftAlerts.$inferSelect;
type FailsafeRow = typeof riskFailsafeEvents.$inferSelect;

export interface DriftMonitoringDependencies {
  database?: Database;
  now?: () => Date;
  thresholds?: DriftThresholds;
  minSamples?: number;
  /** Default comparison window. */
  windowMinutes?: number;
  /**
   * Outbound alert dispatch (notification/email adapter). Alerts are always
   * persisted; this port is what makes them reach a human. Failures are
   * reported in the snapshot result, never by losing the snapshot. Defaults to
   * the application notification service; pass null to disable for a test.
   */
  notifier?: DriftAlertNotifier | null;
  /** Notification publisher used by the default notifier and chain alerts. */
  notifications?: MonitoringNotificationPublisher | null;
}

export interface DriftAlertNotificationResult {
  delivered: number;
  failed: number;
  errors: string[];
}

export interface DriftAlertNotifier {
  notify(input: {
    snapshot: SnapshotRow;
    alerts: AlertRow[];
  }): Promise<DriftAlertNotificationResult>;
}

export interface DriftSnapshotResult {
  snapshot: SnapshotRow;
  alerts: AlertRow[];
  /** Null when no alert fired or no notifier is configured. */
  notification: DriftAlertNotificationResult | null;
}

export interface DriftOverview {
  latest: SnapshotRow | null;
  openAlerts: AlertRow[];
  recentFailsafe: FailsafeRow[];
}

const DEFAULT_WINDOW_MINUTES = 1_440;
const MIN_WINDOW_MINUTES = 60;
const MAX_WINDOW_MINUTES = 10_080;
const MAX_ROWS = 20_000;
const MAX_FEATURES = 50;

function requireActor(actor: RiskActor | null | undefined): RiskActor {
  if (!actor?.userId?.trim()) {
    throw new RiskError("RISK_UNAUTHENTICATED", "Authentication is required");
  }
  return actor;
}

function requireAdmin(actor: RiskActor | null | undefined): RiskActor {
  const checked = requireActor(actor);
  if (checked.role !== "admin" && checked.role !== "superAdmin") {
    throw new RiskError("RISK_FORBIDDEN", "Administrator role is required");
  }
  return checked;
}

/** NaN/Infinity are not representable in jsonb, so snapshots store 0 instead. */
function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function probability(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  if (value < 0 || value > 1) return null;
  return value;
}

/** Numeric feature samples, plus amount and score as first-class signals. */
function featureSamples(
  rows: readonly {
    amountMinor: number;
    score: number;
    features: Record<string, number | string> | null;
  }[],
): Record<string, number[]> {
  const out: Record<string, number[]> = { amountMinor: [], score: [] };
  for (const row of rows) {
    out["amountMinor"]!.push(row.amountMinor);
    out["score"]!.push(row.score);
    for (const [key, value] of Object.entries(row.features ?? {})) {
      if (typeof value !== "number" || !Number.isFinite(value)) continue;
      (out[key] ??= []).push(value);
    }
  }
  const names = Object.keys(out).sort();
  const kept: Record<string, number[]> = {};
  for (const name of names.slice(0, MAX_FEATURES)) kept[name] = out[name]!;
  return kept;
}

export function createFraudMonitoringService(deps: DriftMonitoringDependencies = {}) {
  const database = deps.database ?? defaultDb;
  const now = deps.now ?? (() => new Date());
  const thresholds = deps.thresholds ?? DEFAULT_DRIFT_THRESHOLDS;
  const minSamples = deps.minSamples ?? 30;
  const defaultWindowMinutes = deps.windowMinutes ?? DEFAULT_WINDOW_MINUTES;
  const notifications =
    deps.notifications === null
      ? null
      : (deps.notifications ?? createNotificationServiceForRequest());
  const notifier =
    deps.notifier === null || notifications === null
      ? null
      : (deps.notifier ?? createAdminDriftNotifier({ notifications, database }));

  /**
   * The drift job: reads real assessments for the window, splits it in half
   * (baseline = older, current = newer), computes feature PSI/KS, score PSI/KS,
   * calibration ECE/Brier against matured analyst labels and review-rate drift,
   * then persists the snapshot and dispatches one alert row per breached
   * signal. Safe to run from a scheduler or the admin API.
   */
  async function captureDriftSnapshot(
    actor: RiskActor,
    input: { windowMinutes?: number } = {},
  ): Promise<DriftSnapshotResult> {
    requireAdmin(actor);
    const windowMinutes = Math.min(
      Math.max(input.windowMinutes ?? defaultWindowMinutes, MIN_WINDOW_MINUTES),
      MAX_WINDOW_MINUTES,
    );
    const windowEnd = now();
    const windowStart = new Date(windowEnd.getTime() - windowMinutes * 60_000);

    const rows = await database
      .select({
        id: fraudAssessments.id,
        createdAt: fraudAssessments.createdAt,
        amountMinor: fraudAssessments.amountMinor,
        score: fraudAssessments.score,
        decision: fraudAssessments.decision,
        features: fraudAssessments.features,
        calibratedScore: fraudAssessments.calibratedScore,
        productionProbability: fraudAssessments.productionProbability,
        modelVersion: fraudAssessments.modelVersion,
      })
      .from(fraudAssessments)
      .where(
        and(
          gte(fraudAssessments.createdAt, windowStart),
          lt(fraudAssessments.createdAt, windowEnd),
        ),
      )
      .orderBy(asc(fraudAssessments.createdAt), asc(fraudAssessments.id))
      .limit(MAX_ROWS);

    const half = Math.floor(rows.length / 2);
    const baselineRows = rows.slice(0, half);
    const currentRows = rows.slice(half);

    const featureReports: FraudFeatureDriftReport[] = evaluateFeatureDrift(
      featureSamples(baselineRows),
      featureSamples(currentRows),
      thresholds,
      minSamples,
    ).map((report) => ({
      feature: report.feature,
      psi: finite(report.psi),
      ks: finite(report.ks),
      status: report.status,
      expectedCount: report.expectedCount,
      actualCount: report.actualCount,
    }));

    const scoreReport = scoreDistributionDrift(
      baselineRows.map((row) => row.score),
      currentRows.map((row) => row.score),
      thresholds,
      minSamples,
    );

    // Matured human labels for calibration; a review flag is not a label.
    const decided =
      rows.length === 0
        ? []
        : await database
            .select({
              assessmentId: analystQueue.assessmentId,
              finalLabel: analystQueue.finalLabel,
            })
            .from(analystQueue)
            .where(
              and(
                inArray(
                  analystQueue.assessmentId,
                  rows.map((row) => row.id),
                ),
                inArray(analystQueue.finalLabel, [0, 1]),
              ),
            );
    const labelByAssessment = new Map<string, number>();
    for (const entry of decided) {
      if (entry.assessmentId !== null && entry.finalLabel !== null) {
        labelByAssessment.set(entry.assessmentId, entry.finalLabel);
      }
    }
    const pairs = (subset: typeof rows) => {
      const predicted: number[] = [];
      const actual: number[] = [];
      for (const row of subset) {
        const label = labelByAssessment.get(row.id);
        if (label === undefined) continue;
        const value = probability(row.calibratedScore ?? row.productionProbability ?? row.score);
        if (value === null) continue;
        predicted.push(value);
        actual.push(label);
      }
      return { predicted, actual };
    };
    const calibration = calibrationDrift(pairs(baselineRows), pairs(currentRows));

    const reviewSample = (subset: typeof rows) => ({
      reviewed: subset.filter((row) => row.decision !== "approve").length,
      total: subset.length,
    });
    const review = reviewRateDrift(reviewSample(baselineRows), reviewSample(currentRows));

    const status: DriftStatus = worstDriftStatus([
      ...featureReports.map((report) => report.status as DriftStatus),
      scoreReport.status,
      calibration.status,
      review.status,
    ]);

    const [snapshot] = await database
      .insert(fraudDriftSnapshots)
      .values({
        windowStart,
        windowEnd,
        windowMinutes,
        modelVersion: currentRows.at(-1)?.modelVersion ?? baselineRows.at(-1)?.modelVersion ?? null,
        assessmentCount: rows.length,
        featureReports,
        scorePsi: finite(scoreReport.psi),
        scoreKs: finite(scoreReport.ks),
        calibrationEce: finite(calibration.expectedCalibrationError),
        calibrationBrier: finite(calibration.brier),
        reviewRate: finite(review.currentRate),
        reviewRateBaseline: finite(review.baselineRate),
        reviewRateDrift: Number.isFinite(review.relativeChange) ? review.relativeChange : 0,
        status,
      })
      .returning();
    if (!snapshot) throw new RiskError("RISK_PERSISTENCE_FAILED", "Drift snapshot was not stored");

    const alertInputs: {
      metric: string;
      level: "watch" | "alert";
      value: number;
      threshold: number;
      message: string;
    }[] = [];
    const pushAlert = (
      metric: string,
      level: DriftStatus,
      value: number,
      watch: number,
      alert: number,
    ) => {
      if (level !== "watch" && level !== "alert") return;
      const threshold = level === "alert" ? alert : watch;
      alertInputs.push({
        metric,
        level,
        value: finite(value),
        threshold,
        message: `${metric} ${finite(value).toFixed(3)} crossed ${level} threshold ${threshold}`,
      });
    };
    for (const report of featureReports) {
      pushAlert(
        `feature:${report.feature}`,
        report.status as DriftStatus,
        report.psi,
        thresholds.watch,
        thresholds.alert,
      );
    }
    pushAlert("score:psi", scoreReport.status, scoreReport.psi, thresholds.watch, thresholds.alert);
    pushAlert(
      "calibration:ece",
      calibration.status,
      calibration.expectedCalibrationError,
      thresholds.ksWatch ?? 0.05,
      thresholds.ksAlert ?? 0.1,
    );
    pushAlert("review_rate", review.status, review.relativeChange, 0.25, 0.5);

    const alerts =
      alertInputs.length === 0
        ? []
        : await database
            .insert(fraudDriftAlerts)
            .values(alertInputs.map((alert) => ({ ...alert, snapshotId: snapshot.id })))
            .returning();

    // Dispatch after persisting: the alert row is the durable record, the
    // notification is the outbound attempt. A delivery failure is returned
    // with the snapshot instead of failing the job.
    let notification: DriftAlertNotificationResult | null = null;
    if (alerts.length > 0 && notifier) {
      try {
        notification = await notifier.notify({ snapshot, alerts });
      } catch (error) {
        notification = {
          delivered: 0,
          failed: alerts.length,
          errors: [error instanceof Error ? error.message : "alert notification failed"],
        };
      }
    }

    return { snapshot, alerts, notification };
  }

  return {
    captureDriftSnapshot,

    /**
     * Scheduled verification of both append-only chains. A break is recorded
     * in the fail-safe log and pushed to administrators; the run returns the
     * verdict instead of throwing so one monitoring job can alert in place.
     */
    async runChainVerification(
      actor: RiskActor,
      input: { maxEntries?: number; batchSize?: number } = {},
    ): Promise<AuditChainVerificationRun> {
      requireAdmin(actor);
      return await runAuditChainVerification({
        actor,
        database,
        ...(input.maxEntries !== undefined ? { maxEntries: input.maxEntries } : {}),
        ...(input.batchSize !== undefined ? { batchSize: input.batchSize } : {}),
        notifications,
      });
    },

    async listSnapshots(actor: RiskActor, input: { limit?: number } = {}): Promise<SnapshotRow[]> {
      requireAdmin(actor);
      const limit = Math.min(Math.max(input.limit ?? 20, 1), 100);
      return await database
        .select()
        .from(fraudDriftSnapshots)
        .orderBy(desc(fraudDriftSnapshots.capturedAt))
        .limit(limit);
    },

    async listAlerts(
      actor: RiskActor,
      input: { limit?: number; openOnly?: boolean } = {},
    ): Promise<AlertRow[]> {
      requireAdmin(actor);
      const limit = Math.min(Math.max(input.limit ?? 50, 1), 200);
      const conditions = input.openOnly === false ? [] : [isNull(fraudDriftAlerts.acknowledgedAt)];
      return await database
        .select()
        .from(fraudDriftAlerts)
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(fraudDriftAlerts.dispatchedAt))
        .limit(limit);
    },

    async acknowledgeAlert(actor: RiskActor, alertId: string): Promise<AlertRow> {
      const admin = requireAdmin(actor);
      const [row] = await database
        .update(fraudDriftAlerts)
        .set({ acknowledgedAt: now(), acknowledgedBy: admin.userId })
        .where(eq(fraudDriftAlerts.id, alertId))
        .returning();
      if (!row) throw new RiskError("RISK_EVENT_NOT_FOUND", "Drift alert was not found");
      return row;
    },

    /** Recent fail-safe events (degraded decisions), newest first. */
    async listFailsafeEvents(
      actor: RiskActor,
      input: { limit?: number } = {},
    ): Promise<FailsafeRow[]> {
      requireAdmin(actor);
      const limit = Math.min(Math.max(input.limit ?? 50, 1), 200);
      return await database
        .select()
        .from(riskFailsafeEvents)
        .orderBy(desc(riskFailsafeEvents.createdAt))
        .limit(limit);
    },

    async getOverview(actor: RiskActor): Promise<DriftOverview> {
      requireAdmin(actor);
      const [latest] = await database
        .select()
        .from(fraudDriftSnapshots)
        .orderBy(desc(fraudDriftSnapshots.capturedAt))
        .limit(1);
      const openAlerts = await database
        .select()
        .from(fraudDriftAlerts)
        .where(isNull(fraudDriftAlerts.acknowledgedAt))
        .orderBy(desc(fraudDriftAlerts.dispatchedAt))
        .limit(20);
      const recentFailsafe = await database
        .select()
        .from(riskFailsafeEvents)
        .orderBy(desc(riskFailsafeEvents.createdAt))
        .limit(10);
      return { latest: latest ?? null, openAlerts, recentFailsafe };
    },
  };
}

export type FraudMonitoringService = ReturnType<typeof createFraudMonitoringService>;
