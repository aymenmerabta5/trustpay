import "server-only";

import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  analystQueue,
  db as defaultDb,
  fraudModelRegistry,
  fraudShadowDecisions,
  type FraudModelStatus,
} from "@repo/database";
import type { RiskActor } from "../../ledger/contracts";
import type { AuditPort } from "../../ledger/ports";
import { RiskError } from "../errors";
import { averagePrecision, shouldPromoteChallenger } from "./drift";
import { activateThresholdVersion, ensureThresholdVersion } from "./versions";

type Database = typeof defaultDb;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Executor = Database | Transaction;
type ModelRow = typeof fraudModelRegistry.$inferSelect;

export interface FraudModelRegistryDependencies {
  database?: Database;
  now?: () => Date;
  audit?: AuditPort | null;
}

export interface RegisterModelInput {
  modelName: string;
  modelVersion: string;
  artifactHash: string;
  thresholds: Record<string, number>;
  trainedAt?: Date | string | null;
  metadata?: Record<string, unknown>;
}

export interface PromotionReport {
  championVersion: string | null;
  challengerVersion: string;
  metric: "pr_auc" | "precision" | "recall";
  shadowSamples: number;
  championMetric: number;
  challengerMetric: number;
  promote: boolean;
  reason: string;
}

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

function thresholdValue(thresholds: Record<string, number>, key: string): number | null {
  const value = thresholds[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function validateThresholds(thresholds: Record<string, number>): { review: number; block: number } {
  const review = thresholdValue(thresholds, "review");
  const block = thresholdValue(thresholds, "block");
  if (review === null || block === null || review < 0 || block > 1 || review > block) {
    throw new RiskError(
      "RISK_INVALID_INPUT",
      "thresholds must contain review and block with 0 <= review <= block <= 1",
    );
  }
  return { review, block };
}

function decisionFor(score: number, thresholds: Record<string, number>): string {
  const review = thresholdValue(thresholds, "review") ?? Number.POSITIVE_INFINITY;
  const block = thresholdValue(thresholds, "block") ?? Number.POSITIVE_INFINITY;
  if (score >= block) return "block";
  if (score >= review) return "review";
  return "approve";
}

/**
 * The champion row a serving path must obey, optionally scoped to one model
 * family. The scoring service uses this instead of the shipped artifact's
 * built-in thresholds, so promotion and rollback change what production serves.
 */
export async function loadChampionModel(
  executor: Executor,
  modelName?: string,
): Promise<ModelRow | null> {
  const [row] = await executor
    .select()
    .from(fraudModelRegistry)
    .where(
      modelName
        ? and(
            eq(fraudModelRegistry.status, "champion"),
            eq(fraudModelRegistry.modelName, modelName),
          )
        : eq(fraudModelRegistry.status, "champion"),
    )
    .orderBy(desc(fraudModelRegistry.activatedAt))
    .limit(1);
  return row ?? null;
}

/** The active challenger, optionally scoped to one model family. */
export async function loadChallengerModel(
  executor: Executor,
  modelName?: string,
): Promise<ModelRow | null> {
  const [row] = await executor
    .select()
    .from(fraudModelRegistry)
    .where(
      modelName
        ? and(
            eq(fraudModelRegistry.status, "challenger"),
            eq(fraudModelRegistry.modelName, modelName),
          )
        : eq(fraudModelRegistry.status, "challenger"),
    )
    .orderBy(desc(fraudModelRegistry.createdAt))
    .limit(1);
  return row ?? null;
}

export function createFraudModelRegistryService(deps: FraudModelRegistryDependencies = {}) {
  const database = deps.database ?? defaultDb;
  const now = deps.now ?? (() => new Date());
  const audit = deps.audit ?? null;

  async function auditRecord(entry: Parameters<AuditPort["record"]>[0]): Promise<void> {
    if (audit) await audit.record(entry);
  }

  async function loadModel(modelId: string): Promise<ModelRow> {
    const [row] = await database
      .select()
      .from(fraudModelRegistry)
      .where(eq(fraudModelRegistry.id, modelId))
      .limit(1);
    if (!row) throw new RiskError("RISK_EVENT_NOT_FOUND", "Model version was not found");
    return row;
  }

  async function champion(modelName?: string): Promise<ModelRow | null> {
    return await loadChampionModel(database, modelName);
  }

  async function challenger(modelName?: string): Promise<ModelRow | null> {
    return await loadChallengerModel(database, modelName);
  }

  async function setStatus(modelId: string, status: FraudModelStatus, at: Date): Promise<ModelRow> {
    const [row] = await database
      .update(fraudModelRegistry)
      .set({
        status,
        ...(status === "champion" ? { activatedAt: at } : {}),
        ...(status === "retired" ? { retiredAt: at } : {}),
      })
      .where(eq(fraudModelRegistry.id, modelId))
      .returning();
    if (!row) throw new RiskError("RISK_EVENT_NOT_FOUND", "Model version was not found");
    return row;
  }

  /**
   * Shadow statistics joined to matured human dispositions. A shadow row counts
   * only when its assessment produced a queue item with a final label, so the
   * comparison uses outcomes instead of model agreement.
   */
  async function shadowStats(input: {
    championVersion: string;
    challengerVersion: string;
  }): Promise<{
    samples: number;
    championPrecision: number;
    challengerPrecision: number;
    championRecall: number;
    challengerRecall: number;
    championPrAuc: number;
    challengerPrAuc: number;
  }> {
    const rows = await database
      .select({
        championDecision: fraudShadowDecisions.championDecision,
        challengerDecision: fraudShadowDecisions.challengerDecision,
        championScore: fraudShadowDecisions.championScore,
        challengerScore: fraudShadowDecisions.challengerScore,
        finalLabel: analystQueue.finalLabel,
      })
      .from(fraudShadowDecisions)
      .innerJoin(analystQueue, eq(analystQueue.assessmentId, fraudShadowDecisions.assessmentId))
      .where(
        and(
          eq(fraudShadowDecisions.championModelVersion, input.championVersion),
          eq(fraudShadowDecisions.challengerModelVersion, input.challengerVersion),
          inArray(analystQueue.finalLabel, [0, 1]),
        ),
      )
      .limit(50_000);

    const scores = (side: "champion" | "challenger") => {
      let flagged = 0;
      let truePositive = 0;
      for (const row of rows) {
        if (row.finalLabel !== 1) continue;
        const decision = side === "champion" ? row.championDecision : row.challengerDecision;
        if (decision !== "approve") truePositive += 1;
      }
      for (const row of rows) {
        const decision = side === "champion" ? row.championDecision : row.challengerDecision;
        if (decision !== "approve") flagged += 1;
      }
      const totalFraud = rows.filter((row) => row.finalLabel === 1).length;
      return {
        precision: flagged === 0 ? 0 : truePositive / flagged,
        recall: totalFraud === 0 ? 0 : truePositive / totalFraud,
      };
    };
    const championScores = scores("champion");
    const challengerScores = scores("challenger");
    const labels = rows.map((row) => row.finalLabel as number);
    return {
      samples: rows.length,
      championPrecision: championScores.precision,
      challengerPrecision: challengerScores.precision,
      championRecall: championScores.recall,
      challengerRecall: challengerScores.recall,
      championPrAuc: averagePrecision(
        labels,
        rows.map((row) => row.championScore),
      ),
      challengerPrAuc: averagePrecision(
        labels,
        rows.map((row) => row.challengerScore),
      ),
    };
  }

  const service = {
    async listModels(actor: RiskActor): Promise<ModelRow[]> {
      requireAdmin(actor);
      return await database
        .select()
        .from(fraudModelRegistry)
        .orderBy(desc(fraudModelRegistry.createdAt))
        .limit(200);
    },

    async registerModel(actor: RiskActor, input: RegisterModelInput): Promise<ModelRow> {
      const admin = requireAdmin(actor);
      const modelName = input.modelName?.trim();
      const modelVersion = input.modelVersion?.trim();
      const artifactHash = input.artifactHash?.trim();
      if (!modelName || !modelVersion || !artifactHash) {
        throw new RiskError(
          "RISK_INVALID_INPUT",
          "modelName, modelVersion and artifactHash are required",
        );
      }
      validateThresholds(input.thresholds ?? {});
      const trainedAt =
        input.trainedAt === undefined || input.trainedAt === null
          ? null
          : new Date(input.trainedAt);
      if (trainedAt && Number.isNaN(trainedAt.getTime())) {
        throw new RiskError("RISK_INVALID_INPUT", "trainedAt is not a valid timestamp");
      }
      const [row] = await database
        .insert(fraudModelRegistry)
        .values({
          modelName,
          modelVersion,
          artifactHash,
          thresholds: input.thresholds,
          trainedAt,
          metadata: input.metadata ?? {},
          status: "candidate",
        })
        .onConflictDoNothing()
        .returning();
      if (!row) {
        throw new RiskError(
          "RISK_CONFLICT",
          "A model with this artifact hash or model version already exists",
        );
      }
      await auditRecord({
        actorUserId: admin.userId,
        action: "fraud.model_registered",
        entityType: "fraud_model_registry",
        entityId: row.id,
        meta: { modelName, modelVersion },
      });
      return row;
    },

    /** Put a candidate into shadow mode (challenger). Only one challenger. */
    async startShadow(
      actor: RiskActor,
      input: { modelId: string; sampleRate?: number },
    ): Promise<ModelRow> {
      const admin = requireAdmin(actor);
      const target = await loadModel(input.modelId);
      if (target.status === "champion" || target.status === "retired") {
        throw new RiskError("RISK_CONFLICT", "Only a candidate or challenger can shadow");
      }
      const sampleRate = input.sampleRate ?? 0.1;
      if (!Number.isFinite(sampleRate) || sampleRate <= 0 || sampleRate > 1) {
        throw new RiskError("RISK_INVALID_INPUT", "sampleRate must be within (0, 1]");
      }
      const at = now();
      const [row] = await database
        .update(fraudModelRegistry)
        .set({
          status: "challenger",
          metadata: { ...target.metadata, shadowSampleRate: sampleRate },
          activatedAt: at,
        })
        .where(eq(fraudModelRegistry.id, target.id))
        .returning();
      await database
        .update(fraudModelRegistry)
        .set({ status: "candidate" })
        .where(
          and(
            eq(fraudModelRegistry.status, "challenger"),
            eq(fraudModelRegistry.modelName, target.modelName),
            sql`${fraudModelRegistry.id} <> ${target.id}`,
          ),
        );
      await auditRecord({
        actorUserId: admin.userId,
        action: "fraud.model_shadow_started",
        entityType: "fraud_model_registry",
        entityId: target.id,
        meta: { modelVersion: target.modelVersion, sampleRate },
      });
      return row!;
    },

    /** Promotion gate: compare shadow outcomes before activating. */
    async promotionReport(
      actor: RiskActor,
      input: {
        challengerId: string;
        metric?: "pr_auc" | "precision" | "recall";
        minDelta?: number;
      },
    ): Promise<PromotionReport> {
      requireAdmin(actor);
      const target = await loadModel(input.challengerId);
      if (target.status !== "challenger") {
        throw new RiskError("RISK_CONFLICT", "Only a challenger can be evaluated for promotion");
      }
      const current = await champion(target.modelName);
      if (!current) {
        throw new RiskError("RISK_CONFLICT", "There is no champion to compare the challenger with");
      }
      const metric = input.metric ?? "precision";
      const championVersion = current.modelVersion;
      const stats = await shadowStats({
        championVersion,
        challengerVersion: target.modelVersion,
      });
      const metricFor = (side: "champion" | "challenger"): number => {
        if (metric === "recall")
          return side === "champion" ? stats.championRecall : stats.challengerRecall;
        if (metric === "pr_auc")
          return side === "champion" ? stats.championPrAuc : stats.challengerPrAuc;
        return side === "champion" ? stats.championPrecision : stats.challengerPrecision;
      };
      const championMetric = metricFor("champion");
      const challengerMetric = metricFor("challenger");
      const sampleRate =
        typeof target.metadata?.["shadowSampleRate"] === "number"
          ? (target.metadata["shadowSampleRate"] as number)
          : 0.1;
      const gate = shouldPromoteChallenger({
        config: {
          championVersion,
          challengerVersion: target.modelVersion,
          shadowSampleRate: sampleRate,
          minShadowSamples: 30,
        },
        shadowSamples: stats.samples,
        championMetric,
        challengerMetric,
        metric,
        ...(input.minDelta !== undefined ? { minDelta: input.minDelta } : {}),
      });
      return {
        championVersion: current?.modelVersion ?? null,
        challengerVersion: target.modelVersion,
        metric,
        shadowSamples: stats.samples,
        championMetric,
        challengerMetric,
        promote: gate.promote,
        reason: gate.reason,
      };
    },

    /**
     * Activate a model as champion. A challenger must pass the promotion gate
     * unless a super-admin forces the change (recorded in the audit entry).
     */
    async activateModel(
      actor: RiskActor,
      input: {
        modelId: string;
        metric?: "pr_auc" | "precision" | "recall";
        minDelta?: number;
        force?: boolean;
      },
    ): Promise<ModelRow> {
      const admin = requireAdmin(actor);
      const target = await loadModel(input.modelId);
      if (target.status === "champion") return target;
      if (target.status === "retired") {
        throw new RiskError("RISK_CONFLICT", "A retired model cannot be activated; re-register it");
      }
      if (input.force === true && admin.role !== "superAdmin") {
        throw new RiskError("RISK_FORBIDDEN", "Only a supervisor can force activation");
      }
      const previous = await champion(target.modelName);
      let gateReason: string | null = null;
      if (previous && input.force !== true) {
        // A candidate may not jump the queue: only a challenger that passed the
        // promotion gate becomes champion. The first champion is a bootstrap.
        if (target.status !== "challenger") {
          throw new RiskError(
            "RISK_CONFLICT",
            "Only a challenger can be activated; start shadow mode first or force as a supervisor",
          );
        }
        const report = await service.promotionReport(admin, {
          challengerId: target.id,
          ...(input.metric ? { metric: input.metric } : {}),
          ...(input.minDelta !== undefined ? { minDelta: input.minDelta } : {}),
        });
        if (!report.promote) {
          throw new RiskError(
            "RISK_CONFLICT",
            `Challenger did not pass the promotion gate: ${report.reason}`,
          );
        }
        gateReason = report.reason;
      }
      const at = now();
      return await database.transaction(async (tx) => {
        if (previous) {
          await tx
            .update(fraudModelRegistry)
            .set({ status: "previous" })
            .where(eq(fraudModelRegistry.id, previous.id));
        }
        const [row] = await tx
          .update(fraudModelRegistry)
          .set({
            status: "champion",
            activatedAt: at,
            retiredAt: null,
            promotedFrom: previous?.modelVersion ?? null,
          })
          .where(eq(fraudModelRegistry.id, target.id))
          .returning();
        const { review, block } = validateThresholds(target.thresholds);
        const version = await ensureThresholdVersion(tx, {
          modelName: target.modelName,
          modelVersion: target.modelVersion,
          review,
          block,
          policy: { shadowSampleRate: Number(target.metadata?.["shadowSampleRate"] ?? 0.1) },
          createdById: admin.userId,
          at,
        });
        await activateThresholdVersion(tx, { version, modelName: target.modelName, at });
        await auditRecord({
          actorUserId: admin.userId,
          action: "fraud.model_activated",
          entityType: "fraud_model_registry",
          entityId: target.id,
          meta: {
            modelVersion: target.modelVersion,
            previousVersion: previous?.modelVersion ?? null,
            forced: input.force === true,
            gateReason,
            thresholdVersion: version,
          },
        });
        return row!;
      });
    },

    async retireModel(actor: RiskActor, modelId: string): Promise<ModelRow> {
      const admin = requireAdmin(actor);
      const target = await loadModel(modelId);
      if (target.status === "champion") {
        throw new RiskError(
          "RISK_CONFLICT",
          "The champion cannot be retired; activate or roll back first",
        );
      }
      const row = await setStatus(modelId, "retired", now());
      await auditRecord({
        actorUserId: admin.userId,
        action: "fraud.model_retired",
        entityType: "fraud_model_registry",
        entityId: modelId,
        meta: { modelVersion: target.modelVersion },
      });
      return row;
    },

    /** Move the champion pointer back to the previous version of the same model family. */
    async rollbackModel(actor: RiskActor, input: { toModelId?: string } = {}): Promise<ModelRow> {
      const admin = requireAdmin(actor);
      const anyChampion = await champion();
      if (!anyChampion) throw new RiskError("RISK_CONFLICT", "There is no champion to roll back");
      let target: ModelRow | null = null;
      if (input.toModelId) {
        target = await loadModel(input.toModelId);
      } else {
        const [row] = await database
          .select()
          .from(fraudModelRegistry)
          .where(
            and(
              eq(fraudModelRegistry.status, "previous"),
              eq(fraudModelRegistry.modelName, anyChampion.modelName),
            ),
          )
          .orderBy(desc(fraudModelRegistry.activatedAt))
          .limit(1);
        target = row ?? null;
      }
      if (!target) throw new RiskError("RISK_CONFLICT", "No previous champion is available");
      const current = await champion(target.modelName);
      if (!current) throw new RiskError("RISK_CONFLICT", "There is no champion to roll back");
      if (target.id === current.id) {
        throw new RiskError("RISK_CONFLICT", "The target is already the champion");
      }
      if (target.status !== "previous") {
        throw new RiskError(
          "RISK_CONFLICT",
          "Rollback target must be a previous champion; use activation to promote a challenger",
        );
      }
      const at = now();
      return await database.transaction(async (tx) => {
        // Keep the outgoing champion warm as the next rollback target.
        await tx
          .update(fraudModelRegistry)
          .set({ status: "previous" })
          .where(eq(fraudModelRegistry.id, current.id));
        const [row] = await tx
          .update(fraudModelRegistry)
          .set({
            status: "champion",
            activatedAt: at,
            retiredAt: null,
            promotedFrom: current.modelVersion,
          })
          .where(eq(fraudModelRegistry.id, target!.id))
          .returning();
        const { review, block } = validateThresholds(target!.thresholds);
        const version = await ensureThresholdVersion(tx, {
          modelName: target!.modelName,
          modelVersion: target!.modelVersion,
          review,
          block,
          policy: {},
          createdById: admin.userId,
          at,
        });
        await activateThresholdVersion(tx, { version, modelName: target!.modelName, at });
        await auditRecord({
          actorUserId: admin.userId,
          action: "fraud.model_rolled_back",
          entityType: "fraud_model_registry",
          entityId: target!.id,
          meta: {
            fromVersion: current.modelVersion,
            toVersion: target!.modelVersion,
            thresholdVersion: version,
          },
        });
        return row!;
      });
    },

    /** Scoring-path lookup: the active champion, or null when the registry is empty. */
    getChampion(modelName?: string): Promise<ModelRow | null> {
      return champion(modelName);
    },

    /** Scoring-path lookup: the active challenger, or null. */
    getChallenger(modelName?: string): Promise<ModelRow | null> {
      return challenger(modelName);
    },

    /** Challenge band for a score under a model's thresholds (used in shadow). */
    classify(score: number, thresholds: Record<string, number>): string {
      return decisionFor(score, thresholds);
    },
  };

  return service;
}

export type FraudModelRegistryService = ReturnType<typeof createFraudModelRegistryService>;
