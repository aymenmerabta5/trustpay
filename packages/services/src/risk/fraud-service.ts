import "server-only";

import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import {
  analystDecisions,
  analystQueue,
  db as defaultDb,
  fraudAssessments,
  hashDecisionEntry,
  merchants,
  riskRules,
  transfers,
  users,
  type FraudCostBreakdown,
} from "@repo/database";
import type { AuditPort } from "../ledger/ports";
import type { RiskActor } from "../ledger/contracts";
import { RiskError } from "./errors";
import { summarizeDispositions } from "./fraud/metrics";
import {
  FRAUD_MODEL_BUNDLE,
  FRAUD_MODEL_VERSION,
  detectQrFraud,
  type FraudDetectionResult,
} from "./fraud/model";
import type { FraudAction } from "./fraud/cost-policy";
import type { FraudPreScoringContext } from "./fraud/policy";
import {
  parseEmvCoPayload,
  validateQrPayload,
  type MerchantRegistryEntry,
} from "./qr/qr-integrity";
import {
  qrPreScoringContext,
  qrVerificationSummary,
  type QrVerificationSummary,
} from "./qr/qr-pre-scoring";
import type {
  AnalystDecisionRecord,
  AnalystDisposition,
  AnalystQueueItem,
  FraudEnvironment,
  FraudMetrics,
  FraudScoreResult,
  ScoreQrPaymentInput,
} from "./fraud-contracts";

type Database = typeof defaultDb;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Executor = Database | Transaction;

export interface FraudServiceDependencies {
  database?: Database;
  now?: () => Date;
  /** AuditPort (`audit_logs` writer); composed by the transport alongside the risk service. */
  audit?: AuditPort;
}

const HOUR_MS = 3_600_000;
const QUEUE_PAGE_LIMIT = 50;
const METRICS_MIN_DAYS = 1;
const METRICS_MAX_DAYS = 365;
const OPEN_STATUSES = ["pending", "in_review", "escalated"] as const;
const DISPOSITIONS: readonly string[] = ["confirmed_fraud", "legitimate", "escalated"];
const STATUSES: readonly string[] = ["pending", "in_review", "decided", "escalated", "expired"];
const ENVIRONMENTS: readonly string[] = ["production", "sandbox", "benchmark"];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Queue urgency for the cost-sensitive action: block first, review last. */
function queueUrgency(action: FraudAction): { priority: number; slaHours: number } {
  switch (action) {
    case "block":
      return { priority: 1, slaHours: 2 };
    case "hold":
      return { priority: 2, slaHours: 4 };
    case "challenge":
      return { priority: 3, slaHours: 12 };
    case "review":
      return { priority: 4, slaHours: 24 };
    default:
      return { priority: 5, slaHours: 48 };
  }
}

function toMinor(dzd: number): number {
  return Math.round(dzd * 100);
}

function costBreakdown(detection: FraudDetectionResult): FraudCostBreakdown | null {
  if (!detection.expectedLoss) return null;
  const costs = detection.expectedLoss.costs;
  return {
    approve: toMinor(costs.approve),
    review: toMinor(costs.review),
    challenge: toMinor(costs.challenge),
    hold: toMinor(costs.hold),
    block: toMinor(costs.block),
  };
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

function requireSupervisor(actor: RiskActor | null | undefined): RiskActor {
  const checked = requireActor(actor);
  if (checked.role !== "superAdmin") {
    throw new RiskError("RISK_FORBIDDEN", "Supervisor role is required");
  }
  return checked;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function cursorWhere(
  column: typeof analystQueue.flaggedAt,
  id: typeof analystQueue.id,
  cursor?: string,
) {
  if (!cursor) return undefined;
  const [iso, value] = cursor.split("|");
  if (!iso || !value) return undefined;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return undefined;
  return sql`((${column}, ${id}) < (${at}, ${value}) OR (${column} < ${at}))`;
}

function logCursorWhere(cursor?: string) {
  if (!cursor) return undefined;
  const [iso, value] = cursor.split("|");
  if (!iso || !value) return undefined;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return undefined;
  return sql`((${analystDecisions.occurredAt}, ${analystDecisions.id}) < (${at}, ${value}) OR (${analystDecisions.occurredAt} < ${at}))`;
}

function normalizeNotes(notes?: string): string | null {
  const value = notes?.trim();
  if (!value) return null;
  if (value.length > 2000) {
    throw new RiskError("RISK_INVALID_INPUT", "notes must be at most 2000 characters");
  }
  return value;
}

function normalizeReasonCodes(codes?: string[]): string[] | null {
  if (!codes?.length) return null;
  if (codes.length > 20) {
    throw new RiskError("RISK_INVALID_INPUT", "at most 20 reason codes are allowed");
  }
  const normalized = [...new Set(codes.map((code) => code.trim()).filter(Boolean))];
  if (normalized.some((code) => code.length > 64)) {
    throw new RiskError("RISK_INVALID_INPUT", "reason codes must be at most 64 characters");
  }
  return normalized.length > 0 ? normalized : null;
}

function toDisposition(disposition: AnalystDisposition): {
  finalLabel: number | null;
  status: "decided" | "escalated";
} {
  if (disposition === "confirmed_fraud") return { finalLabel: 1, status: "decided" };
  if (disposition === "legitimate") return { finalLabel: 0, status: "decided" };
  return { finalLabel: null, status: "escalated" };
}

function parseBlacklist(condition: Record<string, unknown>): { kind: string; value: string }[] {
  const out: { kind: string; value: string }[] = [];
  const entries = condition["entries"];
  if (Array.isArray(entries)) {
    for (const entry of entries) {
      if (!entry || typeof entry !== "object") continue;
      const { kind, value } = entry as { kind?: unknown; value?: unknown };
      if (typeof kind === "string" && typeof value === "string" && value.trim()) {
        out.push({ kind: kind.trim().toLowerCase(), value: value.trim() });
      }
    }
  }
  for (const [kind, key] of [
    ["user", "userIds"],
    ["email", "emails"],
    ["device", "deviceIds"],
    ["ip", "ipAddresses"],
  ] as const) {
    const list = condition[key];
    if (Array.isArray(list)) {
      for (const value of list) {
        if (typeof value === "string" && value.trim()) out.push({ kind, value: value.trim() });
      }
    }
  }
  return out;
}

export function createFraudService(deps: FraudServiceDependencies = {}) {
  const database = deps.database ?? defaultDb;
  const now = deps.now ?? (() => new Date());
  const audit: AuditPort | null = deps.audit ?? null;
  const layout = FRAUD_MODEL_BUNDLE.pipeline;

  async function auditRecord(entry: Parameters<AuditPort["record"]>[0]): Promise<void> {
    if (audit) await audit.record(entry);
  }

  function pickCategory(feature: string, value: string | undefined, fallback: string): string {
    const allowed = layout.catFeatureValues[feature] ?? [];
    const chosen = value?.trim() ? value.trim() : fallback;
    if (allowed.length > 0 && !allowed.includes(chosen)) {
      throw new RiskError("RISK_INVALID_INPUT", `Unknown ${feature} value: ${chosen}`);
    }
    return chosen;
  }

  async function isBlacklisted(input: {
    userId: string | null;
    deviceId: string | null;
    ipAddress: string | null;
    email: string | null;
  }): Promise<boolean> {
    const [rule] = await database
      .select()
      .from(riskRules)
      .where(and(eq(riskRules.code, "blacklist_global"), eq(riskRules.enabled, true)))
      .limit(1);
    if (!rule) return false;
    const condition =
      rule.condition && typeof rule.condition === "object" && !Array.isArray(rule.condition)
        ? (rule.condition as Record<string, unknown>)
        : {};
    const entries = parseBlacklist(condition);
    const values: Record<string, (string | null)[]> = {
      user: [input.userId],
      email: [input.email?.toLowerCase() ?? null],
      device: [input.deviceId],
      ip: [input.ipAddress],
    };
    return entries.some((entry) => {
      const candidates = values[entry.kind] ?? [];
      const target = entry.kind === "email" ? entry.value.toLowerCase() : entry.value;
      return candidates.some((candidate) => candidate !== null && candidate === target);
    });
  }

  /**
   * Merchant registry for QR verification. The EMVCo merchant reference is
   * resolved deterministically: an id match wins for uuid-shaped references,
   * and the slug is only consulted when no id matched (a slug can look like a
   * uuid, so an OR with LIMIT 1 could shadow a suspended merchant). Only an
   * active merchant is "verified", a suspended one is rejected, and every
   * other status is unknown. There is no trusted-merchant list yet, so an
   * active merchant is the current trust signal.
   */
  async function merchantRegistryEntries(
    merchantReference: string | null,
  ): Promise<MerchantRegistryEntry[]> {
    const reference = merchantReference?.trim();
    if (!reference) return [];
    const columns = {
      name: merchants.businessName,
      status: merchants.status,
      createdAt: merchants.createdAt,
    };
    let row: { name: string; status: string; createdAt: Date } | undefined;
    if (UUID_PATTERN.test(reference)) {
      [row] = await database
        .select(columns)
        .from(merchants)
        .where(eq(merchants.id, reference))
        .limit(1);
    }
    if (!row) {
      [row] = await database
        .select(columns)
        .from(merchants)
        .where(eq(merchants.slug, reference))
        .limit(1);
    }
    if (!row) return [];
    return [
      {
        merchantId: reference,
        displayName: row.name,
        status:
          row.status === "active"
            ? "verified"
            : row.status === "suspended"
              ? "suspended"
              : "unknown",
        trusted: row.status === "active",
        firstSeenAt: row.createdAt,
      },
    ];
  }

  async function appendDecision(
    tx: Transaction,
    input: {
      queueId: string;
      txnId: string;
      actorType: "analyst" | "supervisor" | "system" | "simulator";
      actorId: string;
      action: string;
      fromStatus: string | null;
      toStatus: string | null;
      dispositionBefore: string | null;
      dispositionAfter: string | null;
      reasonCodes?: string[];
      scoreSnapshot?: number | null;
      notes?: string | null;
      requestId?: string | null;
    },
  ): Promise<void> {
    // Serialize the chain tail across concurrent transactions.
    await tx.execute(sql`select pg_advisory_xact_lock(741852963::bigint)`);
    const [previous] = await tx
      .select({ entryHash: analystDecisions.entryHash, occurredAt: analystDecisions.occurredAt })
      .from(analystDecisions)
      .orderBy(desc(analystDecisions.occurredAt), desc(analystDecisions.id))
      .limit(1);
    const id = randomUUID();
    // Strictly monotonic even when the wall clock is skewed backwards: the
    // chain order (occurredAt, id) must match insertion order.
    const wallClock = now();
    const occurredAt = previous
      ? new Date(Math.max(wallClock.getTime(), previous.occurredAt.getTime() + 1))
      : wallClock;
    const prevHash = previous?.entryHash ?? null;
    const reasonCodes = input.reasonCodes ?? null;
    const scoreSnapshot = input.scoreSnapshot ?? null;
    const notes = input.notes ?? null;
    const requestId = input.requestId ?? null;
    const entryHash = hashDecisionEntry({
      id,
      prevHash,
      queueId: input.queueId,
      txnId: input.txnId,
      actorType: input.actorType,
      actorId: input.actorId,
      action: input.action,
      fromStatus: input.fromStatus,
      toStatus: input.toStatus,
      dispositionBefore: input.dispositionBefore,
      dispositionAfter: input.dispositionAfter,
      reasonCodes,
      scoreSnapshot,
      notes,
      requestId,
      occurredAt,
    });
    await tx.insert(analystDecisions).values({
      id,
      queueId: input.queueId,
      txnId: input.txnId,
      actorType: input.actorType,
      actorId: input.actorId,
      action: input.action,
      fromStatus: input.fromStatus,
      toStatus: input.toStatus,
      dispositionBefore: input.dispositionBefore,
      dispositionAfter: input.dispositionAfter,
      reasonCodes,
      scoreSnapshot,
      notes,
      occurredAt,
      requestId,
      prevHash,
      entryHash,
    });
  }

  async function loadQueueRow(executor: Executor, queueId: string, lock = false) {
    const query = executor.select().from(analystQueue).where(eq(analystQueue.id, queueId)).limit(1);
    const [row] = lock ? await query.for("update") : await query;
    if (!row) throw new RiskError("RISK_QUEUE_NOT_FOUND", "Analyst queue item was not found");
    return row;
  }

  interface QueueEvidence {
    amountMinor: number | null;
    currency: string | null;
    payerUserId: string | null;
    merchantId: string | null;
    deviceId: string | null;
    ipAddress: string | null;
  }

  const NO_EVIDENCE: QueueEvidence = {
    amountMinor: null,
    currency: null,
    payerUserId: null,
    merchantId: null,
    deviceId: null,
    ipAddress: null,
  };

  function queueItem(
    row: typeof analystQueue.$inferSelect,
    explanations: string[],
    evidence: QueueEvidence = NO_EVIDENCE,
  ): AnalystQueueItem {
    return {
      id: row.id,
      assessmentId: row.assessmentId,
      txnId: row.txnId,
      environment: row.environment,
      flaggedAt: row.flaggedAt,
      flaggedBy: row.flaggedBy,
      modelName: row.modelName,
      modelVersion: row.modelVersion,
      score: row.score,
      decision: row.decision,
      recommendedAction: row.recommendedAction as FraudAction | null,
      amountBand: row.amountBand as AnalystQueueItem["amountBand"],
      expectedLossMinor: row.expectedLossMinor,
      thresholdReview: row.thresholdReview,
      thresholdBlock: row.thresholdBlock,
      reasonCodes: row.reasonCodes,
      explanations,
      amountMinor: evidence.amountMinor,
      currency: evidence.currency,
      payerUserId: evidence.payerUserId,
      merchantId: evidence.merchantId,
      deviceId: evidence.deviceId,
      ipAddress: evidence.ipAddress,
      priority: row.priority,
      status: row.status,
      assignedAnalystId: row.assignedAnalystId,
      assignedAt: row.assignedAt,
      slaDueAt: row.slaDueAt,
      disposition: row.disposition,
      dispositionSource: row.dispositionSource,
      analystId: row.analystId,
      dispositionReasonCodes: row.dispositionReasonCodes,
      decidedAt: row.decidedAt,
      finalLabel: row.finalLabel,
      notes: row.notes,
      supersededByQueueId: row.supersededByQueueId,
      updatedAt: row.updatedAt,
    };
  }

  function decisionRecord(row: typeof analystDecisions.$inferSelect): AnalystDecisionRecord {
    return { ...row };
  }

  async function scorePayment(
    actor: RiskActor,
    input: ScoreQrPaymentInput,
  ): Promise<FraudScoreResult> {
    const checked = requireActor(actor);
    const payerUserId = input.payerUserId ?? checked.userId;
    const isAdmin = checked.role === "admin" || checked.role === "superAdmin";
    if (payerUserId !== checked.userId && !isAdmin) {
      throw new RiskError("RISK_FORBIDDEN", "Payments can only be scored for your own account");
    }
    if (
      input.amountDzd !== undefined &&
      input.amountMinor !== undefined &&
      Math.round(input.amountDzd * 100) !== input.amountMinor
    ) {
      throw new RiskError("RISK_INVALID_INPUT", "amountDzd and amountMinor disagree");
    }
    const amountDzd =
      input.amountDzd ?? (input.amountMinor !== undefined ? input.amountMinor / 100 : undefined);
    if (amountDzd === undefined || !Number.isFinite(amountDzd) || amountDzd <= 0) {
      throw new RiskError("RISK_INVALID_INPUT", "amountDzd or amountMinor must be positive");
    }
    const amountMinor = Math.round(amountDzd * 100);
    const currency = (input.currency ?? "DZD").trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new RiskError("RISK_INVALID_INPUT", "currency must be a 3-letter code");
    }
    // Only an admin may label events production/benchmark; everyone else is sandbox.
    const environment: FraudEnvironment = isAdmin ? (input.environment ?? "sandbox") : "sandbox";
    if (!ENVIRONMENTS.includes(environment)) {
      throw new RiskError("RISK_INVALID_INPUT", "environment is invalid");
    }

    const channel = pickCategory("channel", input.channel, "mobile");
    const payerHomeWilaya = pickCategory("payer_home_wilaya", input.payerHomeWilaya, "Alger");
    const merchantWilaya = pickCategory("merchant_wilaya", input.merchantWilaya, payerHomeWilaya);
    const ipWilaya = pickCategory("ip_wilaya", input.ipWilaya, payerHomeWilaya);
    const merchantSectorNaa = pickCategory("merchant_sector_naa", input.merchantSectorNaa, "G");
    const scfRevenueAccount = pickCategory("scf_revenue_account", input.scfRevenueAccount, "700");
    const deviceOs = pickCategory("device_os", input.deviceOs, "android");

    // Non-admins cannot backdate the event or supply their own velocity:
    // those values drive the decision and must come from server state.
    const eventTime = isAdmin && input.eventTime ? new Date(input.eventTime) : now();
    if (Number.isNaN(eventTime.getTime())) {
      throw new RiskError("RISK_INVALID_INPUT", "eventTime is not a valid timestamp");
    }
    const since = new Date(eventTime.getTime() - HOUR_MS);
    const deviceAgeDays = input.deviceAgeDays ?? 365;
    const failedPins1h = input.failedPins1h ?? 0;
    if (!Number.isFinite(deviceAgeDays) || deviceAgeDays < 0) {
      throw new RiskError("RISK_INVALID_INPUT", "deviceAgeDays must be non-negative");
    }
    if (!Number.isInteger(failedPins1h) || failedPins1h < 0) {
      throw new RiskError("RISK_INVALID_INPUT", "failedPins1h must be a non-negative integer");
    }

    const supplied = isAdmin ? input.velocity : undefined;
    for (const [name, value] of Object.entries(supplied ?? {})) {
      if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
        throw new RiskError("RISK_INVALID_INPUT", `${name} must be non-negative`);
      }
    }
    let payerTxnCount1h = supplied?.payerTxnCount1h;
    let payerAmountSum1h = supplied?.payerAmountSum1h;
    let deviceTxnCount1h = supplied?.deviceTxnCount1h;
    let merchantTxnCount1h = supplied?.merchantTxnCount1h;

    if (payerTxnCount1h === undefined || payerAmountSum1h === undefined) {
      const rows = await database
        .select({ amountMinor: transfers.amountMinor, createdAt: transfers.createdAt })
        .from(transfers)
        .where(
          and(
            eq(transfers.senderUserId, payerUserId),
            gte(transfers.createdAt, since),
            sql`${transfers.createdAt} <= ${eventTime}`,
          ),
        )
        .orderBy(desc(transfers.createdAt))
        .limit(500);
      payerTxnCount1h ??= rows.length + 1;
      payerAmountSum1h ??= rows.reduce((sum, row) => sum + row.amountMinor / 100, amountDzd);
    }
    if (merchantTxnCount1h === undefined) {
      if (input.merchantId) {
        const [row] = await database
          .select({ total: sql<number>`count(*)` })
          .from(fraudAssessments)
          .where(
            and(
              eq(fraudAssessments.merchantId, input.merchantId),
              gte(fraudAssessments.createdAt, since),
            ),
          );
        merchantTxnCount1h = Number(row?.total ?? 0) + 1;
      } else {
        merchantTxnCount1h = 1;
      }
    }
    deviceTxnCount1h ??= payerTxnCount1h;

    const [userRow] = await database
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, payerUserId))
      .limit(1);
    const blacklisted = await isBlacklisted({
      userId: payerUserId,
      deviceId: input.deviceId ?? null,
      ipAddress: input.ipAddress ?? null,
      email: userRow?.email ?? null,
    });

    // QR payload integrity runs before the model: a hard reject is a block,
    // warnings are explained but never raise the decision on their own.
    let preScoring: FraudPreScoringContext | undefined;
    let qrVerification: QrVerificationSummary | null = null;
    if (
      input.qrPayload === undefined &&
      (input.qrSource !== undefined || input.expectedMerchantName !== undefined)
    ) {
      throw new RiskError(
        "RISK_INVALID_INPUT",
        "qrSource and expectedMerchantName require qrPayload",
      );
    }
    if (input.qrPayload !== undefined) {
      const payload = input.qrPayload.trim();
      if (!payload) throw new RiskError("RISK_INVALID_INPUT", "qrPayload must not be empty");
      if (payload.length > 1024) {
        throw new RiskError("RISK_INVALID_INPUT", "qrPayload is too long");
      }
      const parsed = parseEmvCoPayload(payload);
      const registry = await merchantRegistryEntries(parsed.merchantId);
      const validation = validateQrPayload({
        payload,
        expectedAmountDzd: amountDzd,
        expectedMerchantName: input.expectedMerchantName,
        registry,
        source: input.qrSource ?? "camera",
      });
      preScoring = qrPreScoringContext(validation);
      const entry =
        parsed.merchantId === null
          ? undefined
          : registry.find((candidate) => candidate.merchantId === parsed.merchantId);
      qrVerification = qrVerificationSummary(validation, entry?.trusted ?? false);
    }

    const detection: FraudDetectionResult = detectQrFraud(
      {
        amountDzd,
        channel,
        merchantSectorNaa,
        merchantWilaya,
        scfRevenueAccount,
        payerHomeWilaya,
        ipWilaya,
        deviceOs,
        deviceAgeDays,
        failedPins1h,
        eventTime,
        timezoneOffsetMinutes: input.timezoneOffsetMinutes,
        payerTxnCount1h,
        payerAmountSum1h,
        deviceTxnCount1h,
        merchantTxnCount1h,
      },
      { blacklisted, ...(preScoring ? { preScoring } : {}) },
      // The cost matrix is denominated in DZD; other currencies keep the
      // probability-only thresholds instead of pretending their amount is DZD.
      { costMatrix: currency === "DZD" ? undefined : null },
    );

    const reasonCodeStrings = [...new Set(detection.reasonCodes.map((reason) => reason.code))];
    const persisted = await database.transaction(async (tx) => {
      const [assessment] = await tx
        .insert(fraudAssessments)
        .values({
          environment,
          subjectType: "qr_payment",
          subjectId: input.subjectId ?? null,
          actorUserId: payerUserId,
          merchantId: input.merchantId ?? null,
          deviceId: input.deviceId ?? null,
          ipAddress: input.ipAddress ?? null,
          amountMinor,
          currency,
          decision: detection.decision,
          modelDecision: detection.modelDecision,
          ruleDecision: detection.ruleDecision,
          score: detection.score,
          reviewThreshold: detection.thresholds.review,
          blockThreshold: detection.thresholds.block,
          action: detection.action,
          amountBand: detection.amountBand,
          expectedLossMinor: detection.expectedLoss
            ? toMinor(detection.expectedLoss.chosenCostDzd)
            : null,
          expectedFraudLossMinor: detection.expectedLoss
            ? toMinor(detection.expectedLoss.expectedFraudLossDzd)
            : null,
          costBreakdown: costBreakdown(detection),
          reasonCodes: detection.reasonCodes.map((reason) => ({ ...reason })),
          explanations: detection.explanations,
          modelName: detection.modelName,
          modelVersion: detection.modelVersion,
          features: detection.features,
        })
        .returning();
      if (!assessment) throw new RiskError("RISK_PERSISTENCE_FAILED", "Assessment was not stored");

      let queueId: string | null = null;
      if (detection.decision !== "approve") {
        const txnId = input.subjectId ?? assessment.id;
        const openWhere = and(
          eq(analystQueue.txnId, txnId),
          inArray(analystQueue.status, [...OPEN_STATUSES]),
        );
        const [existing] = await tx
          .select({
            id: analystQueue.id,
            status: analystQueue.status,
            disposition: analystQueue.disposition,
          })
          .from(analystQueue)
          .where(openWhere)
          .limit(1);
        if (existing) {
          // Re-score the open entry in place so the queue (and its evidence
          // join through assessmentId) shows the newest assessment. The
          // unique-open index keeps one row per payment.
          queueId = existing.id;
          const { priority } = queueUrgency(detection.action);
          await tx
            .update(analystQueue)
            .set({
              assessmentId: assessment.id,
              environment,
              modelName: detection.modelName,
              modelVersion: detection.modelVersion,
              score: detection.score,
              decision: detection.decision,
              recommendedAction: detection.action,
              amountBand: detection.amountBand,
              expectedLossMinor: detection.expectedLoss
                ? toMinor(detection.expectedLoss.chosenCostDzd)
                : null,
              thresholdReview: detection.thresholds.review,
              thresholdBlock: detection.thresholds.block,
              reasonCodes: reasonCodeStrings,
              priority,
              updatedAt: now(),
            })
            .where(eq(analystQueue.id, existing.id));
          await appendDecision(tx, {
            queueId: existing.id,
            txnId,
            actorType: "system",
            actorId: "qr-fraud-detector",
            action: "rescore",
            fromStatus: existing.status,
            toStatus: existing.status,
            dispositionBefore: existing.disposition,
            dispositionAfter: existing.disposition,
            reasonCodes: reasonCodeStrings,
            scoreSnapshot: detection.score,
            notes: `Re-scored by ${detection.modelName} (${detection.modelVersion}).`,
          });
        } else {
          const { priority, slaHours } = queueUrgency(detection.action);
          const flaggedAt = now();
          const [queueRow] = await tx
            .insert(analystQueue)
            .values({
              assessmentId: assessment.id,
              txnId,
              environment,
              flaggedAt,
              flaggedBy: "model",
              modelName: detection.modelName,
              modelVersion: detection.modelVersion,
              score: detection.score,
              decision: detection.decision,
              recommendedAction: detection.action,
              amountBand: detection.amountBand,
              expectedLossMinor: detection.expectedLoss
                ? toMinor(detection.expectedLoss.chosenCostDzd)
                : null,
              thresholdReview: detection.thresholds.review,
              thresholdBlock: detection.thresholds.block,
              reasonCodes: reasonCodeStrings,
              priority,
              status: "pending",
              slaDueAt: new Date(flaggedAt.getTime() + slaHours * HOUR_MS),
            })
            .onConflictDoNothing()
            .returning({ id: analystQueue.id });
          if (queueRow) {
            queueId = queueRow.id;
            await appendDecision(tx, {
              queueId,
              txnId,
              actorType: "system",
              actorId: "qr-fraud-detector",
              action: "import",
              fromStatus: null,
              toStatus: "pending",
              dispositionBefore: null,
              dispositionAfter: null,
              reasonCodes: reasonCodeStrings,
              scoreSnapshot: detection.score,
              notes: `Flagged by ${detection.modelName} (${detection.modelVersion}).`,
            });
          } else {
            // A concurrent score won the unique open-entry index.
            const [openRow] = await tx
              .select({ id: analystQueue.id })
              .from(analystQueue)
              .where(openWhere)
              .limit(1);
            queueId = openRow?.id ?? null;
          }
        }
      }
      return { assessment, queueId };
    });

    await auditRecord({
      actorUserId: checked.userId,
      action: "fraud.payment_scored",
      entityType: "fraud_assessment",
      entityId: persisted.assessment.id,
      currency,
      amountMinor,
      meta: {
        payerUserId,
        decision: detection.decision,
        action: detection.action,
        amountBand: detection.amountBand,
        expectedLossMinor: detection.expectedLoss
          ? toMinor(detection.expectedLoss.chosenCostDzd)
          : null,
        score: detection.score,
        queueId: persisted.queueId,
        reasonCodes: reasonCodeStrings,
      },
    });

    return {
      assessmentId: persisted.assessment.id,
      queueId: persisted.queueId,
      decision: detection.decision,
      action: detection.action,
      modelDecision: detection.modelDecision,
      ruleDecision: detection.ruleDecision,
      score: detection.score,
      thresholds: detection.thresholds,
      amountBand: detection.amountBand,
      expectedLoss: detection.expectedLoss,
      reasonCodes: detection.reasonCodes,
      explanations: detection.explanations,
      modelName: detection.modelName,
      modelVersion: detection.modelVersion,
      qrVerification,
    };
  }

  const service = {
    scorePayment,

    async listQueue(
      actor: RiskActor,
      input: {
        limit?: number;
        cursor?: string;
        status?: string;
        disposition?: string;
        decision?: string;
        source?: string;
      } = {},
    ): Promise<{ items: AnalystQueueItem[]; nextCursor: string | null }> {
      requireAdmin(actor);
      const limit = Math.min(Math.max(input.limit ?? QUEUE_PAGE_LIMIT, 1), 100);
      const conditions = [];
      if (input.status) {
        if (!STATUSES.includes(input.status)) {
          throw new RiskError("RISK_INVALID_INPUT", "status is invalid");
        }
        conditions.push(eq(analystQueue.status, input.status));
      }
      if (input.disposition) {
        if (!DISPOSITIONS.includes(input.disposition)) {
          throw new RiskError("RISK_INVALID_INPUT", "disposition is invalid");
        }
        conditions.push(eq(analystQueue.disposition, input.disposition));
      }
      if (input.decision) conditions.push(eq(analystQueue.decision, input.decision));
      if (input.source) conditions.push(eq(analystQueue.dispositionSource, input.source));
      const cw = cursorWhere(analystQueue.flaggedAt, analystQueue.id, input.cursor);
      if (cw) conditions.push(cw);
      const rows = await database
        .select({
          queue: analystQueue,
          explanations: fraudAssessments.explanations,
          amountMinor: fraudAssessments.amountMinor,
          currency: fraudAssessments.currency,
          payerUserId: fraudAssessments.actorUserId,
          merchantId: fraudAssessments.merchantId,
          deviceId: fraudAssessments.deviceId,
          ipAddress: fraudAssessments.ipAddress,
        })
        .from(analystQueue)
        .leftJoin(fraudAssessments, eq(analystQueue.assessmentId, fraudAssessments.id))
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(analystQueue.flaggedAt), desc(analystQueue.id))
        .limit(limit + 1);
      const items = rows
        .slice(0, limit)
        .map((row) => queueItem(row.queue, row.explanations ?? [], row));
      const last = items.at(-1);
      return {
        items,
        nextCursor:
          rows.length > limit && last ? `${last.flaggedAt.toISOString()}|${last.id}` : null,
      };
    },

    async getQueueItem(actor: RiskActor, queueId: string): Promise<AnalystQueueItem> {
      requireAdmin(actor);
      if (!isUuid(queueId)) {
        throw new RiskError("RISK_QUEUE_NOT_FOUND", "Analyst queue item was not found");
      }
      const [row] = await database
        .select({
          queue: analystQueue,
          explanations: fraudAssessments.explanations,
          amountMinor: fraudAssessments.amountMinor,
          currency: fraudAssessments.currency,
          payerUserId: fraudAssessments.actorUserId,
          merchantId: fraudAssessments.merchantId,
          deviceId: fraudAssessments.deviceId,
          ipAddress: fraudAssessments.ipAddress,
        })
        .from(analystQueue)
        .leftJoin(fraudAssessments, eq(analystQueue.assessmentId, fraudAssessments.id))
        .where(eq(analystQueue.id, queueId))
        .limit(1);
      if (!row) throw new RiskError("RISK_QUEUE_NOT_FOUND", "Analyst queue item was not found");
      return queueItem(row.queue, row.explanations ?? [], row);
    },

    async claimQueueItem(actor: RiskActor, input: { queueId: string }): Promise<AnalystQueueItem> {
      const admin = requireAdmin(actor);
      return await database.transaction(async (tx) => {
        const row = await loadQueueRow(tx, input.queueId, true);
        if (row.status !== "pending") {
          throw new RiskError("RISK_QUEUE_CONFLICT", "Only pending items can be claimed");
        }
        if (row.assignedAnalystId && row.assignedAnalystId !== admin.userId) {
          throw new RiskError("RISK_QUEUE_CONFLICT", "This item is assigned to another analyst");
        }
        const [updated] = await tx
          .update(analystQueue)
          .set({
            status: "in_review",
            assignedAnalystId: admin.userId,
            assignedAt: now(),
            updatedAt: now(),
          })
          .where(eq(analystQueue.id, row.id))
          .returning();
        await appendDecision(tx, {
          queueId: row.id,
          txnId: row.txnId,
          actorType: admin.role === "superAdmin" ? "supervisor" : "analyst",
          actorId: admin.userId,
          action: "claim",
          fromStatus: row.status,
          toStatus: "in_review",
          dispositionBefore: row.disposition,
          dispositionAfter: row.disposition,
          scoreSnapshot: row.score,
        });
        await auditRecord({
          actorUserId: admin.userId,
          action: "fraud.queue_claimed",
          entityType: "analyst_queue",
          entityId: row.id,
        });
        return queueItem(updated!, []);
      });
    },

    async assignQueueItem(
      actor: RiskActor,
      input: { queueId: string; analystId: string },
    ): Promise<AnalystQueueItem> {
      const supervisor = requireSupervisor(actor);
      return await database.transaction(async (tx) => {
        const row = await loadQueueRow(tx, input.queueId, true);
        if (!OPEN_STATUSES.includes(row.status as (typeof OPEN_STATUSES)[number])) {
          throw new RiskError("RISK_QUEUE_CONFLICT", "Only open items can be assigned");
        }
        const [target] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.id, input.analystId))
          .limit(1);
        if (!target) {
          throw new RiskError("RISK_ACCOUNT_NOT_FOUND", "Analyst account was not found");
        }
        const [updated] = await tx
          .update(analystQueue)
          .set({
            assignedAnalystId: input.analystId,
            assignedAt: now(),
            updatedAt: now(),
          })
          .where(eq(analystQueue.id, row.id))
          .returning();
        await appendDecision(tx, {
          queueId: row.id,
          txnId: row.txnId,
          actorType: "supervisor",
          actorId: supervisor.userId,
          action: "assign",
          fromStatus: row.status,
          toStatus: row.status,
          dispositionBefore: row.disposition,
          dispositionAfter: row.disposition,
          notes: `Assigned to ${input.analystId}`,
          scoreSnapshot: row.score,
        });
        return queueItem(updated!, []);
      });
    },

    async releaseQueueItem(
      actor: RiskActor,
      input: { queueId: string },
    ): Promise<AnalystQueueItem> {
      const admin = requireAdmin(actor);
      return await database.transaction(async (tx) => {
        const row = await loadQueueRow(tx, input.queueId, true);
        if (row.status !== "in_review") {
          throw new RiskError("RISK_QUEUE_CONFLICT", "Only in-review items can be released");
        }
        if (row.assignedAnalystId !== admin.userId && admin.role !== "superAdmin") {
          throw new RiskError("RISK_FORBIDDEN", "Only the assigned analyst can release this item");
        }
        const [updated] = await tx
          .update(analystQueue)
          .set({ status: "pending", assignedAnalystId: null, assignedAt: null, updatedAt: now() })
          .where(eq(analystQueue.id, row.id))
          .returning();
        await appendDecision(tx, {
          queueId: row.id,
          txnId: row.txnId,
          actorType: "analyst",
          actorId: admin.userId,
          action: "release",
          fromStatus: row.status,
          toStatus: "pending",
          dispositionBefore: row.disposition,
          dispositionAfter: row.disposition,
          scoreSnapshot: row.score,
        });
        return queueItem(updated!, []);
      });
    },

    async setDisposition(
      actor: RiskActor,
      input: {
        queueId: string;
        disposition: AnalystDisposition;
        reasonCodes?: string[];
        notes?: string;
        /** Demo/testing only: records a clearly-labelled simulated disposition. */
        simulated?: boolean;
      },
    ): Promise<AnalystQueueItem> {
      const admin = requireAdmin(actor);
      if (!DISPOSITIONS.includes(input.disposition)) {
        throw new RiskError("RISK_INVALID_INPUT", "disposition is invalid");
      }
      const simulated = input.simulated === true;
      const reasonCodes = normalizeReasonCodes(input.reasonCodes);
      const notes = normalizeNotes(input.notes);
      return await database.transaction(async (tx) => {
        const row = await loadQueueRow(tx, input.queueId, true);
        if (row.status !== "in_review") {
          throw new RiskError("RISK_QUEUE_CONFLICT", "Claim the item before deciding it");
        }
        if (row.assignedAnalystId !== admin.userId && admin.role !== "superAdmin") {
          throw new RiskError("RISK_FORBIDDEN", "Only the assigned analyst can decide this item");
        }
        if (simulated && row.environment === "production") {
          throw new RiskError(
            "RISK_INVALID_INPUT",
            "Simulated dispositions are not allowed in production",
          );
        }
        const { finalLabel, status } = toDisposition(input.disposition);
        const decidedAt = now();
        const [updated] = await tx
          .update(analystQueue)
          .set({
            status,
            disposition: input.disposition,
            dispositionSource: simulated ? "simulated" : "analyst",
            analystId: simulated ? null : admin.userId,
            dispositionReasonCodes: reasonCodes,
            decidedAt,
            finalLabel,
            notes: notes ?? row.notes,
            updatedAt: decidedAt,
          })
          .where(eq(analystQueue.id, row.id))
          .returning();
        await appendDecision(tx, {
          queueId: row.id,
          txnId: row.txnId,
          actorType: simulated
            ? "simulator"
            : admin.role === "superAdmin"
              ? "supervisor"
              : "analyst",
          actorId: simulated ? `simulator:${admin.userId}` : admin.userId,
          action: "set_disposition",
          fromStatus: row.status,
          toStatus: status,
          dispositionBefore: row.disposition,
          dispositionAfter: input.disposition,
          reasonCodes: reasonCodes ?? undefined,
          notes,
          scoreSnapshot: row.score,
        });
        await auditRecord({
          actorUserId: admin.userId,
          action: "fraud.disposition_set",
          entityType: "analyst_queue",
          entityId: row.id,
          meta: { disposition: input.disposition, simulated },
        });
        return queueItem(updated!, []);
      });
    },

    async escalateQueueItem(
      actor: RiskActor,
      input: { queueId: string; reasonCodes?: string[]; notes?: string },
    ): Promise<AnalystQueueItem> {
      const admin = requireAdmin(actor);
      const reasonCodes = normalizeReasonCodes(input.reasonCodes);
      const notes = normalizeNotes(input.notes);
      return await database.transaction(async (tx) => {
        const row = await loadQueueRow(tx, input.queueId, true);
        if (!OPEN_STATUSES.includes(row.status as (typeof OPEN_STATUSES)[number])) {
          throw new RiskError("RISK_QUEUE_CONFLICT", "Only open items can be escalated");
        }
        if (row.assignedAnalystId !== admin.userId && admin.role !== "superAdmin") {
          throw new RiskError("RISK_FORBIDDEN", "Only the assigned analyst can escalate this item");
        }
        const decidedAt = now();
        const [updated] = await tx
          .update(analystQueue)
          .set({
            status: "escalated",
            disposition: "escalated",
            dispositionSource: "analyst",
            analystId: admin.userId,
            dispositionReasonCodes: reasonCodes,
            decidedAt,
            finalLabel: null,
            notes: notes ?? row.notes,
            updatedAt: decidedAt,
          })
          .where(eq(analystQueue.id, row.id))
          .returning();
        await appendDecision(tx, {
          queueId: row.id,
          txnId: row.txnId,
          actorType: admin.role === "superAdmin" ? "supervisor" : "analyst",
          actorId: admin.userId,
          action: "escalate",
          fromStatus: row.status,
          toStatus: "escalated",
          dispositionBefore: row.disposition,
          dispositionAfter: "escalated",
          reasonCodes: reasonCodes ?? undefined,
          notes,
          scoreSnapshot: row.score,
        });
        return queueItem(updated!, []);
      });
    },

    async reopenQueueItem(
      actor: RiskActor,
      input: { queueId: string; notes?: string },
    ): Promise<AnalystQueueItem> {
      const admin = requireAdmin(actor);
      const notes = normalizeNotes(input.notes);
      return await database.transaction(async (tx) => {
        const row = await loadQueueRow(tx, input.queueId, true);
        if (row.status !== "decided" && row.status !== "escalated" && row.status !== "expired") {
          throw new RiskError("RISK_QUEUE_CONFLICT", "Only closed items can be reopened");
        }
        if (row.analystId && row.analystId !== admin.userId && admin.role !== "superAdmin") {
          throw new RiskError(
            "RISK_FORBIDDEN",
            "Only a supervisor can reopen another analyst's item",
          );
        }
        const [otherOpen] = await tx
          .select({ id: analystQueue.id })
          .from(analystQueue)
          .where(
            and(
              eq(analystQueue.txnId, row.txnId),
              inArray(analystQueue.status, [...OPEN_STATUSES]),
              ne(analystQueue.id, row.id),
            ),
          )
          .limit(1);
        if (otherOpen) {
          throw new RiskError(
            "RISK_QUEUE_CONFLICT",
            "Another open queue entry already exists for this payment",
          );
        }
        const [updated] = await tx
          .update(analystQueue)
          .set({
            status: "in_review",
            disposition: null,
            dispositionSource: null,
            analystId: null,
            dispositionReasonCodes: null,
            decidedAt: null,
            finalLabel: null,
            assignedAnalystId: admin.userId,
            assignedAt: now(),
            notes: notes ?? row.notes,
            updatedAt: now(),
          })
          .where(eq(analystQueue.id, row.id))
          .returning();
        await appendDecision(tx, {
          queueId: row.id,
          txnId: row.txnId,
          actorType: admin.role === "superAdmin" ? "supervisor" : "analyst",
          actorId: admin.userId,
          action: "reopen",
          fromStatus: row.status,
          toStatus: "in_review",
          dispositionBefore: row.disposition,
          dispositionAfter: null,
          notes,
          scoreSnapshot: row.score,
        });
        return queueItem(updated!, []);
      });
    },

    async overrideDisposition(
      actor: RiskActor,
      input: {
        queueId: string;
        disposition: AnalystDisposition;
        reasonCodes?: string[];
        notes?: string;
      },
    ): Promise<AnalystQueueItem> {
      const supervisor = requireSupervisor(actor);
      if (!DISPOSITIONS.includes(input.disposition)) {
        throw new RiskError("RISK_INVALID_INPUT", "disposition is invalid");
      }
      const reasonCodes = normalizeReasonCodes(input.reasonCodes);
      const notes = normalizeNotes(input.notes);
      return await database.transaction(async (tx) => {
        const row = await loadQueueRow(tx, input.queueId, true);
        if (row.status !== "decided" && row.status !== "escalated") {
          throw new RiskError("RISK_QUEUE_CONFLICT", "Only decided items can be overridden");
        }
        if (input.disposition === row.disposition) {
          throw new RiskError("RISK_CONFLICT", "The item already has this disposition");
        }
        if (row.analystId === supervisor.userId) {
          throw new RiskError(
            "RISK_FORBIDDEN",
            "Another supervisor must review your own disposition",
          );
        }
        const { finalLabel, status } = toDisposition(input.disposition);
        if (status === "escalated") {
          const [otherOpen] = await tx
            .select({ id: analystQueue.id })
            .from(analystQueue)
            .where(
              and(
                eq(analystQueue.txnId, row.txnId),
                inArray(analystQueue.status, [...OPEN_STATUSES]),
                ne(analystQueue.id, row.id),
              ),
            )
            .limit(1);
          if (otherOpen) {
            throw new RiskError(
              "RISK_QUEUE_CONFLICT",
              "Another open queue entry already exists for this payment",
            );
          }
        }
        const decidedAt = now();
        const [updated] = await tx
          .update(analystQueue)
          .set({
            status,
            disposition: input.disposition,
            dispositionSource: "analyst",
            analystId: supervisor.userId,
            dispositionReasonCodes: reasonCodes,
            decidedAt,
            finalLabel,
            notes: notes ?? row.notes,
            updatedAt: decidedAt,
          })
          .where(eq(analystQueue.id, row.id))
          .returning();
        await appendDecision(tx, {
          queueId: row.id,
          txnId: row.txnId,
          actorType: "supervisor",
          actorId: supervisor.userId,
          action: "override",
          fromStatus: row.status,
          toStatus: status,
          dispositionBefore: row.disposition,
          dispositionAfter: input.disposition,
          reasonCodes: reasonCodes ?? undefined,
          notes,
          scoreSnapshot: row.score,
        });
        await auditRecord({
          actorUserId: supervisor.userId,
          action: "fraud.disposition_overridden",
          entityType: "analyst_queue",
          entityId: row.id,
          meta: { from: row.disposition, to: input.disposition },
        });
        return queueItem(updated!, []);
      });
    },

    async expireQueueItem(
      actor: RiskActor,
      input: { queueId: string; notes?: string },
    ): Promise<AnalystQueueItem> {
      const admin = requireAdmin(actor);
      return await database.transaction(async (tx) => {
        const row = await loadQueueRow(tx, input.queueId, true);
        if (row.status !== "pending" && row.status !== "in_review") {
          throw new RiskError("RISK_QUEUE_CONFLICT", "Only open items can expire");
        }
        const [updated] = await tx
          .update(analystQueue)
          .set({ status: "expired", updatedAt: now() })
          .where(eq(analystQueue.id, row.id))
          .returning();
        await appendDecision(tx, {
          queueId: row.id,
          txnId: row.txnId,
          actorType: "analyst",
          actorId: admin.userId,
          action: "expire",
          fromStatus: row.status,
          toStatus: "expired",
          dispositionBefore: row.disposition,
          dispositionAfter: row.disposition,
          notes: input.notes,
          scoreSnapshot: row.score,
        });
        return queueItem(updated!, []);
      });
    },

    async listDecisionLog(
      actor: RiskActor,
      input: { queueId?: string; txnId?: string; limit?: number; cursor?: string } = {},
    ): Promise<{ items: AnalystDecisionRecord[]; nextCursor: string | null }> {
      requireAdmin(actor);
      const limit = Math.min(Math.max(input.limit ?? QUEUE_PAGE_LIMIT, 1), 100);
      const conditions = [];
      if (input.queueId) {
        if (!isUuid(input.queueId)) {
          throw new RiskError("RISK_INVALID_INPUT", "queueId is invalid");
        }
        conditions.push(eq(analystDecisions.queueId, input.queueId));
      }
      if (input.txnId) conditions.push(eq(analystDecisions.txnId, input.txnId));
      const cw = logCursorWhere(input.cursor);
      if (cw) conditions.push(cw);
      const rows = await database
        .select()
        .from(analystDecisions)
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(analystDecisions.occurredAt), desc(analystDecisions.id))
        .limit(limit + 1);
      const items = rows.slice(0, limit).map(decisionRecord);
      const last = items.at(-1);
      return {
        items,
        nextCursor:
          rows.length > limit && last ? `${last.occurredAt.toISOString()}|${last.id}` : null,
      };
    },

    async getMetrics(actor: RiskActor, input: { days?: number } = {}): Promise<FraudMetrics> {
      requireAdmin(actor);
      const windowDays = Math.min(Math.max(input.days ?? 30, METRICS_MIN_DAYS), METRICS_MAX_DAYS);
      const from = new Date(now().getTime() - windowDays * 24 * HOUR_MS);

      const [assessmentRow] = await database
        .select({
          total: sql<number>`count(*)::int`,
          approve: sql<number>`count(*) filter (where ${fraudAssessments.decision} = 'approve')::int`,
          review: sql<number>`count(*) filter (where ${fraudAssessments.decision} = 'review')::int`,
          block: sql<number>`count(*) filter (where ${fraudAssessments.decision} = 'block')::int`,
        })
        .from(fraudAssessments)
        .where(gte(fraudAssessments.createdAt, from));

      const [openRow] = await database
        .select({
          open: sql<number>`count(*)::int`,
          pending: sql<number>`count(*) filter (where ${analystQueue.status} = 'pending')::int`,
          oldest: sql<string | null>`min(${analystQueue.flaggedAt})`,
          escalated: sql<number>`count(*) filter (where ${analystQueue.status} = 'escalated')::int`,
        })
        .from(analystQueue)
        .where(inArray(analystQueue.status, [...OPEN_STATUSES]));

      // Decisions are windowed by when they were decided, not when they were
      // flagged; legacy rows without decidedAt fall back to flaggedAt.
      const decidedWindow = sql`coalesce(${analystQueue.decidedAt}, ${analystQueue.flaggedAt}) >= ${from}`;
      const [decidedRow] = await database
        .select({ decided: sql<number>`count(*)::int` })
        .from(analystQueue)
        .where(and(eq(analystQueue.status, "decided"), decidedWindow));

      const dispositionRows = await database
        .select({
          disposition: analystQueue.disposition,
          source: analystQueue.dispositionSource,
          total: sql<number>`count(*)::int`,
        })
        .from(analystQueue)
        .where(and(decidedWindow, inArray(analystQueue.disposition, [...DISPOSITIONS])))
        .groupBy(analystQueue.disposition, analystQueue.dispositionSource);

      const dispositions = summarizeDispositions(dispositionRows);
      const oldest = openRow?.oldest ? new Date(openRow.oldest) : null;

      return {
        windowDays,
        assessments: {
          total: assessmentRow?.total ?? 0,
          approve: assessmentRow?.approve ?? 0,
          review: assessmentRow?.review ?? 0,
          block: assessmentRow?.block ?? 0,
        },
        queue: {
          open: openRow?.open ?? 0,
          decided: decidedRow?.decided ?? 0,
          escalated: openRow?.escalated ?? 0,
          oldestOpenAgeHours: oldest
            ? Math.round(((now().getTime() - oldest.getTime()) / HOUR_MS) * 10) / 10
            : null,
        },
        human: {
          ...dispositions.human,
          precisionAtReview: dispositions.precisionAtReview,
          confirmationRate: dispositions.confirmationRate,
        },
        simulated: dispositions.simulated,
        falseAlarms: dispositions.falseAlarms,
        pendingReview: openRow?.pending ?? 0,
        modelBenchmark: {
          modelVersion: FRAUD_MODEL_VERSION,
          publishedTestPrAuc: layout.publishedTestPrAuc,
          publishedTestAuc: layout.publishedTestAuc,
          refitTestPrAuc: layout.refitTestPrAuc,
          noScenarioTestPrAuc: layout.noScenarioTestPrAuc,
          caveat: layout.caveat,
        },
      };
    },
  };

  return service;
}

export type FraudService = ReturnType<typeof createFraudService>;
