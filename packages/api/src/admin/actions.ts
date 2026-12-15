import { ORPCError } from "@orpc/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { auditLogs, db, fraudLabelReviews, fraudModelRegistry } from "@repo/database";
import { createInsightsService, type InsightsActor } from "@repo/services/insights";
import { hasSafetyPermission, type SafetyPermission } from "@repo/services/safety";
import {
  assignFraudCase,
  auditSensitiveRead,
  claimFraudCase,
  closeFraudCase,
  createDriftAlertSource,
  evaluateRetraining,
  exportActiveLearningBatch,
  findStoredLabelByQueueId,
  getPersistedCase,
  isEligibleForTraining,
  labelQualitySummary,
  listFraudCaseItems,
  listFraudLabelReviews,
  listPersistedCases,
  listStoredLabels,
  loadTrainingLabels,
  planSecondaryReviewSample,
  recordFraudLabelReview,
  secondaryReviewMetrics,
  DEFAULT_LABEL_MATURITY_DAYS,
  type FraudCaseItemRecord,
  type FraudCaseRecord,
  type LabelRecord,
} from "@repo/services/risk";
import { createServiceORPCError } from "../utils/service-error";
import type { AdminTransportContext } from "./context";

const insightsErrorCodeMap = {
  INSIGHTS_UNAUTHENTICATED: "UNAUTHORIZED",
  INSIGHTS_FORBIDDEN: "FORBIDDEN",
  INSIGHTS_INVALID_INPUT: "BAD_REQUEST",
  INSIGHTS_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
} as const;

function notImplemented(): never {
  throw new ORPCError("NOT_IMPLEMENTED", {
    message: "Wave 1: implemented by the owning agent (see docs/trustpay/ARCHITECTURE.md)",
  });
}

async function invokeInsights<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return createServiceORPCError(error, {
      codeMap: insightsErrorCodeMap,
      fallbackMessage: "The admin metrics could not be read",
    });
  }
}

function actorOf<TContext extends AdminTransportContext>(context: TContext): InsightsActor {
  const actor = context.paymentsActor ?? context.riskActor ?? null;
  if (!actor?.userId) {
    throw new ORPCError("UNAUTHORIZED", { message: "Authentication is required" });
  }
  if (actor.role !== "admin" && actor.role !== "superAdmin") {
    throw new ORPCError("FORBIDDEN", { message: "Administrator role is required" });
  }
  return actor;
}

interface FraudStaffActor {
  userId: string;
  role: string;
}

/** Any fraud-operations role; the permission check below decides the rest. */
function fraudStaffActorOf<TContext extends AdminTransportContext>(
  context: TContext,
): FraudStaffActor {
  const actor = context.paymentsActor ?? context.riskActor ?? null;
  if (!actor?.userId) {
    throw new ORPCError("UNAUTHORIZED", { message: "Authentication is required" });
  }
  return { userId: actor.userId, role: actor.role ?? "user" };
}

/**
 * Least-privilege gate for the case/label surface: the same TrustPay safety
 * matrix the safety service uses (analyst decides, auditor reads, supervisor
 * assigns/overrides).
 */
function requireFraudPermission<TContext extends AdminTransportContext>(
  context: TContext,
  permission: SafetyPermission,
): FraudStaffActor {
  const actor = fraudStaffActorOf(context);
  if (!hasSafetyPermission(actor.role, permission)) {
    throw new ORPCError("FORBIDDEN", {
      message: `The ${permission} permission is required`,
    });
  }
  return actor;
}

type Call<TContext, TInput> = { context: TContext; input: TInput };

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------

function paymentDto(item: FraudCaseItemRecord) {
  return {
    queueId: item.queueId,
    txnId: item.txnId,
    queueStatus: item.queueStatus,
    topReasons: item.topReasons.map((reason) => ({ ...reason })),
  };
}

function caseDto(record: FraudCaseRecord, items: readonly FraudCaseItemRecord[]) {
  return {
    caseKey: record.caseKey,
    entityKind: record.entityKind as "payer" | "device" | "merchant" | "beneficiary",
    entityHash: record.entityHash,
    status: record.status as "open" | "in_review" | "escalated" | "closed",
    priority: record.priority,
    expectedLossMinor: record.expectedLossMinor,
    itemCount: record.itemCount,
    assignedAnalystId: record.assignedAnalystId,
    claimedAt: iso(record.claimedAt),
    slaDueAt: iso(record.slaDueAt),
    oldestFlaggedAt: iso(record.oldestFlaggedAt),
    closedAt: iso(record.closedAt),
    disposition: record.disposition,
    topReasons: (record.topReasons ?? []).map((reason) => ({ ...reason })),
    payments: items.map(paymentDto),
    updatedAt: record.updatedAt.toISOString(),
  };
}

const caseAuditPort = {
  async record(entry: {
    actorUserId: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    meta?: Record<string, unknown>;
  }): Promise<void> {
    await db.insert(auditLogs).values({
      actorUserId: entry.actorUserId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      meta: entry.meta ?? {},
    });
  },
};

const CASE_READ_FIELDS = [
  "caseKey",
  "entityHash",
  "status",
  "priority",
  "expectedLossMinor",
  "claimedAt",
  "slaDueAt",
  "topReasons",
  "payments",
] as const;

/** Case views are privileged reads: record purpose/role/field names, no values. */
async function auditCaseRead(
  actor: FraudStaffActor,
  entityId: string | null,
  fields: readonly string[] = CASE_READ_FIELDS,
): Promise<void> {
  await auditSensitiveRead(caseAuditPort, {
    actorUserId: actor.userId,
    purpose: "analyst_case_review",
    entityType: "fraud_cases",
    entityId,
    role: actor.role,
    fields,
  });
}

async function loadCaseDto(caseKey: string) {
  const record = await getPersistedCase(db, caseKey);
  if (!record) throw new ORPCError("NOT_FOUND", { message: "The fraud case was not found" });
  const items = await listFraudCaseItems(db, caseKey);
  return caseDto(record, items);
}

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------

function decodeCursor(cursor: string): { createdAt: Date; id: string } {
  const separator = cursor.indexOf("|");
  if (separator <= 0) throw new ORPCError("BAD_REQUEST", { message: "cursor is invalid" });
  const createdAt = new Date(cursor.slice(0, separator));
  const id = cursor.slice(separator + 1);
  if (Number.isNaN(createdAt.getTime()) || id.length === 0) {
    throw new ORPCError("BAD_REQUEST", { message: "cursor is invalid" });
  }
  return { createdAt, id };
}

export function createPaymentsAdminActions<TContext extends AdminTransportContext>() {
  const insights = createInsightsService();

  return {
    getMetrics: async ({
      context,
      input,
    }: Call<TContext, { from?: string; to?: string; currency?: string }>) =>
      await invokeInsights(async () =>
        insights.getMetrics(actorOf(context), {
          currency: input.currency,
          from: input.from ? new Date(input.from) : undefined,
          to: input.to ? new Date(input.to) : undefined,
        }),
      ),

    getOverview: async ({ context, input }: Call<TContext, { days?: number; currency?: string }>) =>
      await invokeInsights(async () => {
        const overview = await insights.getOverview(actorOf(context), input);
        return {
          ...overview,
          recentRiskEvents: overview.recentRiskEvents.map((event) => ({
            ...event,
            createdAt: event.createdAt.toISOString(),
          })),
          recentAudit: overview.recentAudit.map((entry) => ({
            ...entry,
            createdAt: entry.createdAt.toISOString(),
          })),
          generatedAt: overview.generatedAt.toISOString(),
        };
      }),

    /** Real append-only audit reader: filtered, keyset-paginated, itself audited. */
    listAuditLogs: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        limit?: number;
        cursor?: string;
        actorUserId?: string;
        action?: string;
        entityType?: string;
      }
    >) => {
      const actor = requireFraudPermission(context, "audit:read");
      const limit = Math.min(Math.max(input.limit ?? 50, 1), 100);
      const conditions = [];
      if (input.actorUserId) conditions.push(eq(auditLogs.actorUserId, input.actorUserId));
      if (input.action) conditions.push(eq(auditLogs.action, input.action));
      if (input.entityType) conditions.push(eq(auditLogs.entityType, input.entityType));
      if (input.cursor) {
        const cursor = decodeCursor(input.cursor);
        conditions.push(
          sql`(${auditLogs.createdAt}, ${auditLogs.id}) < (${cursor.createdAt}, ${cursor.id}::uuid)`,
        );
      }
      const rows = await db
        .select()
        .from(auditLogs)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
        .limit(limit + 1);
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      // Reading audit data is itself a privileged read: record field names only.
      await db.insert(auditLogs).values({
        actorUserId: actor.userId,
        action: "privacy.sensitive_read",
        entityType: "audit_logs",
        entityId: null,
        meta: {
          purpose: "admin_audit_review",
          role: actor.role,
          fields: ["actorUserId", "action", "entityType", "entityId", "createdAt"],
          filters: {
            actorUserId: input.actorUserId ?? null,
            action: input.action ?? null,
            entityType: input.entityType ?? null,
          },
        },
      });
      return {
        items: page.map((row) => ({
          id: row.id,
          actorUserId: row.actorUserId,
          action: row.action,
          entityType: row.entityType,
          entityId: row.entityId,
          currency: row.currency,
          amountMinor: row.amountMinor,
          createdAt: row.createdAt.toISOString(),
        })),
        nextCursor:
          rows.length > limit && last ? `${last.createdAt.toISOString()}|${last.id}` : null,
      };
    },
    freezeWallet: async () => notImplemented(),
    unfreezeWallet: async () => notImplemented(),
    listUsersRisk: async () => notImplemented(),

    // C1: persisted case management. Reads need queue:read; a claim is the
    // analyst's own work; assignment and final closure stay supervisor powers.
    listFraudCases: async ({
      context,
      input,
    }: Call<
      TContext,
      { status?: "open" | "in_review" | "escalated" | "closed"; limit?: number }
    >) => {
      const actor = requireFraudPermission(context, "queue:read");
      const now = new Date();
      await auditCaseRead(actor, null, ["caseKey", "status", "priority", "topReasons"]);
      const cases = await listPersistedCases(db, {
        ...(input.status ? { status: input.status } : {}),
        limit: input.limit ?? 50,
      });
      const items = [];
      for (const record of cases) {
        items.push(caseDto(record, await listFraudCaseItems(db, record.caseKey)));
      }
      return { items, totalItems: items.length, generatedAt: now.toISOString() };
    },

    getFraudCase: async ({ context, input }: Call<TContext, { caseKey: string }>) => {
      const actor = requireFraudPermission(context, "queue:read");
      await auditCaseRead(actor, input.caseKey);
      return await loadCaseDto(input.caseKey);
    },

    claimFraudCase: async ({ context, input }: Call<TContext, { caseKey: string }>) => {
      const actor = requireFraudPermission(context, "queue:read");
      await claimFraudCase(db, { caseKey: input.caseKey, analystId: actor.userId });
      await auditCaseRead(actor, input.caseKey);
      return await loadCaseDto(input.caseKey);
    },

    assignFraudCase: async ({
      context,
      input,
    }: Call<TContext, { caseKey: string; analystId: string }>) => {
      const actor = requireFraudPermission(context, "queue:assign");
      await assignFraudCase(db, { caseKey: input.caseKey, analystId: input.analystId });
      await auditCaseRead(actor, input.caseKey);
      return await loadCaseDto(input.caseKey);
    },

    closeFraudCase: async ({
      context,
      input,
    }: Call<
      TContext,
      { caseKey: string; disposition: "confirmed_fraud" | "legitimate" | "escalated" }
    >) => {
      const actor = requireFraudPermission(context, "queue:decide");
      await closeFraudCase(db, { caseKey: input.caseKey, disposition: input.disposition });
      await auditCaseRead(actor, input.caseKey);
      return await loadCaseDto(input.caseKey);
    },

    // -----------------------------------------------------------------------
    // Labels and secondary review
    // -----------------------------------------------------------------------

    listActiveLearningBatch: async ({
      context,
      input,
    }: Call<TContext, { limit?: number; minPriority?: number }>) => {
      requireFraudPermission(context, "queue:read");
      const rows = await exportActiveLearningBatch(db, {
        ...(input.limit === undefined ? {} : { limit: input.limit }),
        ...(input.minPriority === undefined ? {} : { minPriority: input.minPriority }),
      });
      return {
        items: rows.map((row) => ({
          queueId: row.queueId,
          score: row.score,
          reviewThreshold: row.reviewThreshold,
          blockThreshold: row.blockThreshold,
          decision: row.decision,
          status: row.status,
          uncertainty: row.uncertainty,
          disagreement: row.disagreement,
          priority: row.priority,
        })),
        generatedAt: new Date().toISOString(),
      };
    },

    recordSecondaryReview: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        queueId: string;
        secondDisposition: "confirmed_fraud" | "legitimate" | "escalated";
        notes?: string;
      }
    >) => {
      const actor = requireFraudPermission(context, "queue:decide");
      const label = await findStoredLabelByQueueId(db, input.queueId);
      if (!label) {
        throw new ORPCError("NOT_FOUND", { message: "The queue item has no materialised label" });
      }
      if (
        label.disposition !== "confirmed_fraud" &&
        label.disposition !== "legitimate" &&
        label.disposition !== "escalated"
      ) {
        throw new ORPCError("BAD_REQUEST", {
          message: "Only a final disposition can be re-reviewed",
        });
      }
      if (label.analystId === actor.userId) {
        throw new ORPCError("FORBIDDEN", {
          message: "The first rater cannot record their own second review",
        });
      }
      const [roundRow] = await db
        .select({ maxRound: sql<number>`coalesce(max(${fraudLabelReviews.round}), 0)` })
        .from(fraudLabelReviews)
        .where(eq(fraudLabelReviews.labelId, label.id));
      const review = await recordFraudLabelReview(db, {
        labelId: label.id,
        queueId: input.queueId,
        reviewerId: actor.userId,
        round: Number(roundRow?.maxRound ?? 0) + 1,
        firstDisposition: label.disposition,
        secondDisposition: input.secondDisposition,
        reviewedAt: new Date(),
        ...(input.notes === undefined ? {} : { notes: input.notes }),
      });
      const metrics = secondaryReviewMetrics(await listFraudLabelReviews(db));
      return {
        review: {
          id: review.id,
          labelId: review.labelId,
          queueId: review.queueId,
          reviewerId: review.reviewerId,
          round: review.round,
          firstDisposition: review.firstDisposition,
          secondDisposition: review.secondDisposition,
          agreed: review.agreed,
          reviewedAt: iso(review.reviewedAt),
        },
        metrics,
      };
    },

    getSecondaryReviewMetrics: async ({ context, input }: Call<TContext, { limit?: number }>) => {
      requireFraudPermission(context, "queue:read");
      const reviews = await listFraudLabelReviews(
        db,
        input.limit === undefined ? {} : { limit: input.limit },
      );
      return secondaryReviewMetrics(reviews);
    },

    /** Scheduled sample caller (the job uses the same function). */
    getSecondaryReviewSample: async ({
      context,
      input,
    }: Call<TContext, { rate?: number; seed?: string; limit?: number }>) => {
      requireFraudPermission(context, "queue:read");
      const sample = await planSecondaryReviewSample(db, {
        ...(input.rate === undefined ? {} : { rate: input.rate }),
        ...(input.seed === undefined ? {} : { seed: input.seed }),
        ...(input.limit === undefined ? {} : { limit: input.limit }),
      });
      return sample.map((entry) => ({
        labelId: entry.labelId,
        queueId: entry.queueId,
        disposition: entry.disposition,
        round: entry.round,
        decidedAt: entry.decidedAt.toISOString(),
        score: entry.score,
      }));
    },

    // The persisted label store is the source of truth, not the live queue.
    getFraudLabelMetrics: async ({ context, input }: Call<TContext, { maturityDays?: number }>) => {
      requireFraudPermission(context, "queue:read");
      const maturityDays = input.maturityDays ?? DEFAULT_LABEL_MATURITY_DAYS;
      const now = new Date();
      const stored = await listStoredLabels(db, { limit: 5_000 });
      const labels: LabelRecord[] = stored.map((row) => ({
        id: row.queueId,
        queueId: row.queueId,
        disposition: row.disposition,
        source: row.source,
        decidedAt: row.decidedAt,
        analystId: row.analystId,
      }));
      const summary = labelQualitySummary(labels);
      let mature = 0;
      let immature = 0;
      for (const label of labels) {
        const eligibility = isEligibleForTraining(label, { now, maturityDays });
        if (eligibility.eligible) mature += 1;
        else if (eligibility.reason === "not_mature") immature += 1;
      }
      const tally = new Map<string, { disposition: string; source: string; total: number }>();
      for (const label of labels) {
        const key = `${label.disposition}|${label.source}`;
        const entry = tally.get(key);
        if (entry) entry.total += 1;
        else tally.set(key, { disposition: label.disposition, source: label.source, total: 1 });
      }
      return {
        maturityDays,
        totalLabels: labels.length,
        ...summary,
        mature,
        immature,
        byDisposition: [...tally.values()].sort(
          (a, b) => a.disposition.localeCompare(b.disposition) || a.source.localeCompare(b.source),
        ),
      };
    },

    // Persisted labels + persisted drift alerts + the champion's training time.
    // No drift boolean or timestamp is accepted from the caller.
    getFraudRetrainingDecision: async ({
      context,
      input,
    }: Call<
      TContext,
      { minConfirmations?: number; maxAgeDays?: number; maturityDays?: number }
    >) => {
      requireFraudPermission(context, "queue:read");
      const now = new Date();
      const [champion] = await db
        .select({
          trainedAt: fraudModelRegistry.trainedAt,
          activatedAt: fraudModelRegistry.activatedAt,
        })
        .from(fraudModelRegistry)
        .where(eq(fraudModelRegistry.status, "champion"))
        .orderBy(desc(fraudModelRegistry.activatedAt))
        .limit(1);
      const lastTrainedAt = champion?.trainedAt ?? champion?.activatedAt ?? null;
      const labels = await loadTrainingLabels(db);
      const driftAlerts = await createDriftAlertSource(db).listActiveAlerts(now);
      const decision = evaluateRetraining({
        labels,
        driftAlerts,
        lastTrainedAt,
        now,
        ...(input.minConfirmations === undefined
          ? {}
          : { minConfirmations: input.minConfirmations }),
        ...(input.maxAgeDays === undefined ? {} : { maxAgeDays: input.maxAgeDays }),
        ...(input.maturityDays === undefined ? {} : { maturityDays: input.maturityDays }),
      });
      return { ...decision, lastTrainedAt: iso(lastTrainedAt) };
    },
  };
}
