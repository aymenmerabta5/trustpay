import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNotNull, ne, sql } from "drizzle-orm";
import {
  analystDecisions,
  analystQueue,
  db as defaultDb,
  fraudAssessments,
  fraudDecisionAudit,
  fraudPolicyConfig,
  fraudShadowDecisions,
  hashDecisionEntry,
  merchants,
  riskRules,
  users,
  type FraudCostBreakdown,
} from "@repo/database";
import type { AuditPort } from "../ledger/ports";
import type { RiskActor } from "../ledger/contracts";
import type { SafetyPermission } from "../safety/rbac";
import { RiskError } from "./errors";
import {
  assessmentRates,
  maturityCutoff,
  maturitySummary,
  mergeMoneyByCurrency,
  summarizeDispositions,
} from "./fraud/metrics";
import { DEFAULT_LABEL_MATURITY_DAYS } from "./labels/label-governance";
import {
  FRAUD_MODEL_BUNDLE,
  FRAUD_MODEL_VERSION,
  FRAUD_THRESHOLDS,
  detectQrFraud,
  type FraudDetectionResult,
} from "./fraud/model";
import {
  hashDecisionAuditEntry,
  hashDecisionInput,
  verifyDecisionInputRecord,
  type DecisionInputEntry,
  type DecisionInputRecord,
} from "./monitoring/decision-chain";
import {
  ensureRuleSetVersion,
  ensureThresholdVersion,
  ruleSetVersionOf,
  thresholdVersionOf,
} from "./monitoring/versions";
import {
  DEFAULT_FRAUD_COST_MATRIX,
  validateFraudCostMatrix,
  type FraudAction,
  type FraudCostMatrix,
} from "./fraud/cost-policy";
import { FRAUD_CALIBRATION, FRAUD_CALIBRATION_VERSION } from "./fraud/calibration";
import { assessFraud, type FraudPreScoringContext } from "./fraud/policy";
import { getRiskFailsafeRuntime } from "./failsafe/failsafe";
import { loadChallengerModel } from "./monitoring/model-registry";
import { loadServingPolicy } from "./monitoring/serving-loader";
import {
  challengerKindOf,
  challengerPolicyDecision,
  deterministicUuid,
  type ServingPolicy,
} from "./monitoring/serving-policy";
import {
  hashAggregateSnapshot,
  hashFeatureVector,
  verifyAssessmentReproducibility,
  type ReproducibilityCheck,
} from "./fraud/reproducibility";
import { loadTrustInputs } from "./fraud/trust-loader";
import { deriveTrustSignals, trustReasonCodes } from "./fraud/trust-signals";
import { deriveDeviceIntegrity, integrityFailed } from "./fraud/device-integrity";
import { loadVelocitySnapshot } from "./fraud/velocity-loader";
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
  /**
   * Cost-sensitive decision matrix (DZD). Omit for the documented defaults;
   * a partial override is merged over them and validated.
   */
  costMatrix?: Partial<FraudCostMatrix>;
}

/** Reproducibility view of one persisted assessment (admin audit path). */
export interface FraudAssessmentAuditRecord {
  id: string;
  subjectId: string | null;
  actorUserId: string | null;
  beneficiaryId: string | null;
  merchantId: string | null;
  deviceId: string | null;
  ipAddress: string | null;
  eventTime: Date | null;
  createdAt: Date;
  decision: string;
  action: string | null;
  amountBand: string | null;
  score: number;
  calibratedScore: number | null;
  productionProbability: number | null;
  calibratorVersion: string | null;
  thresholds: { review: number; block: number };
  expectedLossMinor: number | null;
  expectedFraudLossMinor: number | null;
  challengeIntent: unknown;
  windowDefinition: unknown;
  aggregateSnapshot: unknown;
  aggregateHash: string | null;
  featureVectorHash: string | null;
  policySnapshot: unknown;
  /** Policy-only feature values the decision consumed (persisted + hashed). */
  policyValues: Record<string, number | string> | null;
  reasonCodes: { code: string; label: string; detail: string; source: string }[];
  explanations: string[];
  /** Recomputes both hashes from the stored payloads. */
  verification: ReproducibilityCheck;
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
/** Separate advisory-lock domain from the analyst chain (741852963). */
const DECISION_CHAIN_LOCK = 741852964;
const SHADOW_SAMPLE_RATE_FALLBACK = 0.1;
/** Chain verification streams in pages; the cap is explicit and reported. */
const CHAIN_VERIFY_BATCH_SIZE = 2_000;
const CHAIN_VERIFY_MAX_ENTRIES = 100_000;

/** Deterministic uniform draw in [0, 1) for shadow sampling. */
function shadowDraw(parts: readonly string[]): number {
  const digest = createHash("sha256").update(parts.join("|"), "utf8").digest();
  return digest.readUInt32BE(0) / 4_294_967_296;
}

function numericThreshold(
  thresholds: Record<string, number>,
  key: string,
  fallback: number,
): number {
  const value = thresholds[key];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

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

/**
 * Queue permissions mirrored from `SAFETY_ROLE_MATRIX` in `../safety/rbac.ts`.
 *
 * The oRPC transport checks the permission first; the `requireQueue*` helpers
 * below are defense-in-depth for callers that reach the service directly.
 * `packages/services/tests/risk-queue-access.test.ts` compares both matrices
 * so the accepted role sets cannot drift silently.
 */
export type QueuePermission = Extract<
  SafetyPermission,
  "queue:read" | "queue:decide" | "queue:assign" | "queue:override"
>;

export const QUEUE_ROLE_MATRIX = {
  "queue:read": ["analyst", "auditor", "admin", "superAdmin"],
  "queue:decide": ["analyst", "admin", "superAdmin"],
  "queue:assign": ["admin", "superAdmin"],
  "queue:override": ["admin", "superAdmin"],
} as const satisfies Record<QueuePermission, readonly string[]>;

export function queueRoleAllows(
  role: string | null | undefined,
  permission: QueuePermission,
): boolean {
  if (typeof role !== "string") return false;
  const roles: readonly string[] = QUEUE_ROLE_MATRIX[permission];
  return roles.includes(role);
}

function requireQueuePermission(
  actor: RiskActor | null | undefined,
  permission: QueuePermission,
): RiskActor {
  const checked = requireActor(actor);
  if (!queueRoleAllows(checked.role, permission)) {
    throw new RiskError("RISK_FORBIDDEN", "The operation is not permitted for this role", {
      meta: { permission },
    });
  }
  return checked;
}

function requireQueueReader(actor: RiskActor | null | undefined): RiskActor {
  return requireQueuePermission(actor, "queue:read");
}

function requireQueueDecider(actor: RiskActor | null | undefined): RiskActor {
  return requireQueuePermission(actor, "queue:decide");
}

function requireQueueAssigner(actor: RiskActor | null | undefined): RiskActor {
  return requireQueuePermission(actor, "queue:assign");
}

function requireQueueOverrider(actor: RiskActor | null | undefined): RiskActor {
  return requireQueuePermission(actor, "queue:override");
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

/** Reads the policy-only values persisted beside the velocity snapshot. */
function policyValuesOf(snapshot: unknown): Record<string, number | string> | null {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
  const raw = (snapshot as Record<string, unknown>).policyValues;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, number | string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "number" || typeof value === "string") out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : null;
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
  const costMatrix =
    deps.costMatrix === undefined ? undefined : validateFraudCostMatrix(deps.costMatrix);
  const layout = FRAUD_MODEL_BUNDLE.pipeline;
  /** Last governance versions written by this process (avoids a write per score). */
  let cachedThresholdVersion: string | null = null;
  let cachedRuleSetVersion: string | null = null;

  async function auditRecord(entry: Parameters<AuditPort["record"]>[0]): Promise<void> {
    if (audit) await audit.record(entry);
  }

  /**
   * Cost matrix in force: an explicit dependency override wins, otherwise the
   * validated runtime row, otherwise the documented defaults. Configuration is
   * untrusted input and is validated on every read.
   */
  async function effectiveCostMatrix(executor: Executor): Promise<FraudCostMatrix | undefined> {
    if (costMatrix !== undefined) return costMatrix;
    const [row] = await executor
      .select()
      .from(fraudPolicyConfig)
      .where(eq(fraudPolicyConfig.id, "default"))
      .limit(1);
    const stored = row?.costMatrix ?? {};
    if (Object.keys(stored).length === 0) return undefined;
    return validateFraudCostMatrix(stored as Partial<FraudCostMatrix>);
  }

  function pickCategory(feature: string, value: string | undefined, fallback: string): string {
    const allowed = layout.catFeatureValues[feature] ?? [];
    const chosen = value?.trim() ? value.trim() : fallback;
    if (allowed.length > 0 && !allowed.includes(chosen)) {
      throw new RiskError("RISK_INVALID_INPUT", `Unknown ${feature} value: ${chosen}`);
    }
    return chosen;
  }

  async function isBlacklisted(
    executor: Executor,
    input: {
      userId: string | null;
      deviceId: string | null;
      ipAddress: string | null;
      email: string | null;
    },
  ): Promise<boolean> {
    const [rule] = await executor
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
    executor: Executor,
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
      [row] = await executor
        .select(columns)
        .from(merchants)
        .where(eq(merchants.id, reference))
        .limit(1);
    }
    if (!row) {
      [row] = await executor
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

  /**
   * Append one decision INPUT to the second audit chain: the exact model,
   * threshold and rule-set versions, feature-vector hash, expected loss and
   * decision time. Serialized under its own advisory lock; `decisionAt` is
   * forced strictly monotonic so canonical order matches insertion order.
   */
  async function appendDecisionInput(
    tx: Transaction,
    input: Omit<DecisionInputEntry, "id" | "prevHash" | "decisionAt"> & { decisionAt: Date },
  ): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(${DECISION_CHAIN_LOCK}::bigint)`);
    const [previous] = await tx
      .select({
        entryHash: fraudDecisionAudit.entryHash,
        decisionAt: fraudDecisionAudit.decisionAt,
      })
      .from(fraudDecisionAudit)
      .orderBy(desc(fraudDecisionAudit.decisionAt), desc(fraudDecisionAudit.id))
      .limit(1);
    const id = randomUUID();
    const decisionAt = previous
      ? new Date(Math.max(input.decisionAt.getTime(), previous.decisionAt.getTime() + 1))
      : input.decisionAt;
    const prevHash = previous?.entryHash ?? null;
    const entry: DecisionInputEntry = { ...input, id, decisionAt, prevHash };
    const inputHash = hashDecisionInput(entry);
    const entryHash = hashDecisionAuditEntry({ id, inputHash, prevHash, decisionAt });
    await tx.insert(fraudDecisionAudit).values({
      id,
      assessmentId: entry.assessmentId,
      subjectId: entry.subjectId,
      actorUserId: entry.actorUserId,
      decision: entry.decision,
      action: entry.action,
      championModelVersion: entry.championModelVersion,
      challengerModelVersion: entry.challengerModelVersion,
      thresholdVersion: entry.thresholdVersion,
      ruleSetVersion: entry.ruleSetVersion,
      featureVectorHash: entry.featureVectorHash,
      aggregateHash: entry.aggregateHash,
      score: entry.score,
      expectedLossMinor: entry.expectedLossMinor,
      expectedFraudLossMinor: entry.expectedFraudLossMinor,
      decisionAt,
      inputHash,
      prevHash,
      entryHash,
    });
  }

  interface PagedChainVerification {
    valid: boolean;
    index: number | null;
    entryId: string | null;
    violation: string | null;
    checked: number;
    truncated: boolean;
  }

  /**
   * Stream the decision-input chain in keyset pages. Memory stays bounded by
   * `batchSize`, and `truncated` is true only when the explicit cap stopped the
   * walk before the end of the chain.
   */
  async function verifyDecisionInputPages(
    maxEntries: number,
    batchSize: number,
  ): Promise<PagedChainVerification> {
    let cursor: { at: Date; id: string } | null = null;
    let previous: Pick<DecisionInputRecord, "entryHash"> | null = null;
    let checked = 0;
    for (;;) {
      const pageSize = Math.min(batchSize, maxEntries - checked);
      if (pageSize <= 0) {
        const [more] = await database
          .select({ id: fraudDecisionAudit.id })
          .from(fraudDecisionAudit)
          .where(
            cursor
              ? sql`((${fraudDecisionAudit.decisionAt}, ${fraudDecisionAudit.id}) > (${cursor.at}, ${cursor.id}))`
              : undefined,
          )
          .limit(1);
        return {
          valid: true,
          index: null,
          entryId: null,
          violation: null,
          checked,
          truncated: more !== undefined,
        };
      }
      const rows = await database
        .select()
        .from(fraudDecisionAudit)
        .where(
          cursor
            ? sql`((${fraudDecisionAudit.decisionAt}, ${fraudDecisionAudit.id}) > (${cursor.at}, ${cursor.id}))`
            : undefined,
        )
        .orderBy(asc(fraudDecisionAudit.decisionAt), asc(fraudDecisionAudit.id))
        .limit(pageSize + 1);
      const page = rows.slice(0, pageSize);
      for (const row of page) {
        const record = row as DecisionInputRecord;
        const violation = verifyDecisionInputRecord(record, previous);
        if (violation) {
          return {
            valid: false,
            index: checked,
            entryId: record.id,
            violation,
            checked: checked + 1,
            truncated: false,
          };
        }
        previous = record;
        checked += 1;
        cursor = { at: row.decisionAt, id: row.id };
      }
      if (rows.length <= pageSize) {
        return {
          valid: true,
          index: null,
          entryId: null,
          violation: null,
          checked,
          truncated: false,
        };
      }
      if (checked >= maxEntries) {
        return {
          valid: true,
          index: null,
          entryId: null,
          violation: null,
          checked,
          truncated: true,
        };
      }
    }
  }

  /**
   * Stream the analyst-action chain with the same keyset walk and the same
   * honest truncation contract.
   */
  async function verifyAnalystPages(
    maxEntries: number,
    batchSize: number,
  ): Promise<PagedChainVerification> {
    let cursor: { at: Date; id: string } | null = null;
    let previousEntryHash: string | null = null;
    let checked = 0;
    for (;;) {
      const pageSize = Math.min(batchSize, maxEntries - checked);
      if (pageSize <= 0) {
        const [more] = await database
          .select({ id: analystDecisions.id })
          .from(analystDecisions)
          .where(
            cursor
              ? sql`((${analystDecisions.occurredAt}, ${analystDecisions.id}) > (${cursor.at}, ${cursor.id}))`
              : undefined,
          )
          .limit(1);
        return {
          valid: true,
          index: null,
          entryId: null,
          violation: null,
          checked,
          truncated: more !== undefined,
        };
      }
      const rows = await database
        .select()
        .from(analystDecisions)
        .where(
          cursor
            ? sql`((${analystDecisions.occurredAt}, ${analystDecisions.id}) > (${cursor.at}, ${cursor.id}))`
            : undefined,
        )
        .orderBy(asc(analystDecisions.occurredAt), asc(analystDecisions.id))
        .limit(pageSize + 1);
      const page = rows.slice(0, pageSize);
      for (const row of page) {
        if (previousEntryHash !== null && row.prevHash !== previousEntryHash) {
          return {
            valid: false,
            index: checked,
            entryId: row.id,
            violation: "prev_hash",
            checked: checked + 1,
            truncated: false,
          };
        }
        if (!row.entryHash || row.entryHash !== hashDecisionEntry(row)) {
          return {
            valid: false,
            index: checked,
            entryId: row.id,
            violation: "entry_hash",
            checked: checked + 1,
            truncated: false,
          };
        }
        previousEntryHash = row.entryHash;
        checked += 1;
        cursor = { at: row.occurredAt, id: row.id };
      }
      if (rows.length <= pageSize) {
        return {
          valid: true,
          index: null,
          entryId: null,
          violation: null,
          checked,
          truncated: false,
        };
      }
      if (checked >= maxEntries) {
        return {
          valid: true,
          index: null,
          entryId: null,
          violation: null,
          checked,
          truncated: true,
        };
      }
    }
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
    const deviceAgeDays = input.deviceAgeDays ?? 365;
    const failedPins1h = input.failedPins1h ?? 0;
    if (!Number.isFinite(deviceAgeDays) || deviceAgeDays < 0) {
      throw new RiskError("RISK_INVALID_INPUT", "deviceAgeDays must be non-negative");
    }
    if (!Number.isInteger(failedPins1h) || failedPins1h < 0) {
      throw new RiskError("RISK_INVALID_INPUT", "failedPins1h must be a non-negative integer");
    }

    // One transaction covers every read and the insert below: velocity,
    // blacklist, merchant registry and trust history are read in the same
    // unit of work as the assessment they explain. The velocity aggregate is a
    // single SQL statement (one MVCC snapshot); the append-only decision chain
    // keeps READ COMMITTED so its advisory-lock tail read cannot go stale.
    const persisted = await database.transaction(async (tx) => {
      const deviceIntegrity = deriveDeviceIntegrity({
        userAgent: input.userAgent ?? null,
        deviceOs,
      });
      const trust = await loadTrustInputs(tx, {
        payerUserId,
        merchantId: input.merchantId ?? null,
        deviceId: input.deviceId ?? null,
        userAgent: input.userAgent ?? null,
        ipAddress: input.ipAddress ?? null,
        integrity: deviceIntegrity,
        asOf: eventTime,
      });
      const trustSignals = deriveTrustSignals({
        now: eventTime,
        device: { ...trust.device, integrity: trust.integrity },
        simChangedAt: trust.simChangedAt,
        beneficiary: trust.beneficiary,
        merchant: trust.merchant,
      });
      const trustReasons = trustReasonCodes(trustSignals);

      // Point-in-time, half-open multi-window velocity: every window is
      // `(eventTime - span, eventTime)`, so a backdated payment never sees its
      // own future assessments and edge events are excluded.
      const loadedVelocity = await loadVelocitySnapshot(tx, {
        asOf: eventTime,
        subject: {
          payerId: payerUserId,
          deviceId: input.deviceId ?? null,
          merchantId: input.merchantId ?? null,
          beneficiaryId: trust.counterpartyUserId,
          ip: input.ipAddress ?? null,
          qrId: input.qrId ?? null,
        },
      });
      const velocity = loadedVelocity.policyValues;

      const payerTxnCount1h = velocity.payer_txn_count_1h ?? 0;
      const payerAmountSum1h = velocity.payer_amount_sum_1h ?? 0;
      const deviceTxnCount1h = velocity.device_txn_count_1h ?? 0;
      const merchantTxnCount1h = velocity.merchant_txn_count_1h ?? 0;

      const [userRow] = await tx
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, payerUserId))
        .limit(1);
      const blacklisted = await isBlacklisted(tx, {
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
        const registry = await merchantRegistryEntries(tx, parsed.merchantId);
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

      // QR warnings are advisory pre-scoring reasons; trust is a separate
      // context so it can both raise (reputation) and relieve (trusted
      // counterparty) instead of only ever appending reasons.
      preScoring = preScoring
        ? { decision: preScoring.decision ?? "approve", reasonCodes: preScoring.reasonCodes }
        : undefined;

      const trustContext = {
        trustedBeneficiary: trustSignals.beneficiaryTrusted === 1,
        beneficiarySeenBefore: trustSignals.beneficiarySeenBefore === 1,
        beneficiaryFraudRate: trustSignals.beneficiaryFraudRate,
        merchantTrustTier: trustSignals.merchantTrustTier,
        merchantComplaintRate30d: trustSignals.merchantComplaintRate30d,
        merchantTrusted: trustSignals.merchantTrusted === 1,
        simChangedRecently: trustSignals.simChangedRecently === 1,
        deviceIntegrityFailed: integrityFailed(trustSignals.deviceIntegrity),
        deviceBound: trustSignals.deviceBound === 1,
      };

      const policyValues: Record<string, number | string> = {
        ...velocity,
        payer_txn_count_1h: payerTxnCount1h,
        payer_amount_sum_1h: payerAmountSum1h,
        device_txn_count_1h: deviceTxnCount1h,
        merchant_txn_count_1h: merchantTxnCount1h,
        sim_changed_recently: trustSignals.simChangedRecently,
        device_integrity_failed: integrityFailed(trustSignals.deviceIntegrity) ? 1 : 0,
        device_bound: trustSignals.deviceBound,
      };

      const runtimeCostMatrix = await effectiveCostMatrix(tx);

      let detection: FraudDetectionResult = detectQrFraud(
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
        { blacklisted, ...(preScoring ? { preScoring } : {}), trust: trustContext },
        // The cost matrix is denominated in DZD; other currencies keep the
        // probability-only thresholds instead of pretending their amount is DZD.
        {
          ...(currency === "DZD"
            ? runtimeCostMatrix
              ? { costMatrix: runtimeCostMatrix }
              : {}
            : { costMatrix: null }),
          policyValues,
        },
      );

      let reasonCodeStrings = [...new Set(detection.reasonCodes.map((reason) => reason.code))];
      const decisionAt = now();
      const featureVectorHash = hashFeatureVector(detection.features, policyValues);
      const aggregateSnapshot = {
        ...loadedVelocity.snapshot,
        policyValues,
      } as unknown as Record<string, unknown>;
      const aggregateHash = hashAggregateSnapshot(aggregateSnapshot);

      // --- Champion/challenger + provenance -------------------------------
      // The champion registry is the source of the served threshold policy:
      // promotion and rollback change the decision band here, not only a row
      // in an admin table. The CatBoost artifact itself ships with the app, so
      // the registry version is recorded as policy provenance, never as a
      // claim that different weights were loaded.
      let servingPolicy: ServingPolicy;
      const championRead = await getRiskFailsafeRuntime().run("champion_registry", () =>
        loadServingPolicy(tx, {
          modelName: FRAUD_MODEL_BUNDLE.metadata.name,
          modelVersion: detection.modelVersion,
          thresholds: detection.thresholds,
        }),
      );
      if (championRead.ok && championRead.value) {
        servingPolicy = championRead.value;
      } else {
        // Registry unavailability degrades to the shipped policy; it must
        // never abort a payment.
        servingPolicy = {
          modelName: FRAUD_MODEL_BUNDLE.metadata.name,
          modelVersion: detection.modelVersion,
          artifactHash: null,
          thresholds: detection.thresholds,
          source: "shipped",
          activatedAt: null,
        };
      }
      const championVersion = servingPolicy.modelVersion;
      const championThresholds = servingPolicy.thresholds;
      /** Registry thresholds are jsonb; the shadow log stores a plain record. */
      const championThresholdRecord: Record<string, number> = {
        review: championThresholds.review,
        block: championThresholds.block,
      };
      if (
        servingPolicy.source === "registry" &&
        (championThresholds.review !== detection.thresholds.review ||
          championThresholds.block !== detection.thresholds.block)
      ) {
        // Re-run the pure policy layer under the promoted thresholds so the
        // served decision, action, expected loss and reasons stay consistent.
        const reassessed = assessFraud({
          score: detection.score,
          values: { ...detection.features, ...policyValues },
          policy: {
            thresholds: championThresholds,
            modelVersion: detection.modelVersion,
            ...(currency === "DZD"
              ? runtimeCostMatrix
                ? { costMatrix: runtimeCostMatrix }
                : {}
              : { costMatrix: null }),
          },
          context: { blacklisted, ...(preScoring ? { preScoring } : {}), trust: trustContext },
          costProbability: detection.calibration.production,
          calibratedScore: detection.calibration.calibrated,
          productionProbability: detection.calibration.production,
        });
        detection = {
          ...detection,
          ...reassessed,
          features: detection.features,
          modelName: detection.modelName,
          calibration: detection.calibration,
        };
        reasonCodeStrings = [...new Set(detection.reasonCodes.map((reason) => reason.code))];
      }
      const challengerRow = await loadChallengerModel(tx, FRAUD_MODEL_BUNDLE.metadata.name).catch(
        () => null,
      );
      const challengerActive =
        challengerRow !== null && challengerRow.modelVersion !== championVersion;
      const challengerThresholds =
        challengerRow && challengerActive
          ? {
              review: numericThreshold(
                challengerRow.thresholds,
                "review",
                championThresholds.review,
              ),
              block: numericThreshold(challengerRow.thresholds, "block", championThresholds.block),
            }
          : null;
      // A challenger never silently reuses the champion score: the default is
      // an independent ruleset challenger, and a threshold-policy challenger is
      // explicitly declared in metadata and labelled as sharing the artifact.
      const challengerKind =
        challengerRow && challengerActive ? challengerKindOf(challengerRow.metadata) : null;
      const challengerDecision =
        challengerRow && challengerActive && challengerThresholds && challengerKind
          ? challengerPolicyDecision({
              kind: challengerKind,
              modelScore: detection.score,
              ruleDecision: detection.ruleDecision,
              thresholds: challengerThresholds,
            })
          : null;

      // Threshold version: content-addressed over the exact served policy.
      // The bookkeeping row is written after the payment transaction commits so
      // a monitoring write can never hold or fail a payment.
      const thresholdVersion = thresholdVersionOf({
        modelName: servingPolicy.modelName,
        modelVersion: championVersion,
        review: championThresholds.review,
        block: championThresholds.block,
      });
      const thresholdGovernance =
        thresholdVersion === cachedThresholdVersion
          ? null
          : {
              version: thresholdVersion,
              modelName: servingPolicy.modelName,
              modelVersion: championVersion,
              review: championThresholds.review,
              block: championThresholds.block,
            };

      // Rule-set version: content-addressed over every DB rule (enabled or
      // not), so a kill switch or a condition edit is always a new version.
      const ruleRows = await tx
        .select({
          code: riskRules.code,
          version: riskRules.version,
          status: riskRules.status,
          enabled: riskRules.enabled,
          action: riskRules.action,
          priority: riskRules.priority,
          condition: riskRules.condition,
          owner: riskRules.owner,
          createdAt: riskRules.createdAt,
        })
        .from(riskRules)
        .orderBy(asc(riskRules.code))
        .limit(500);
      const ruleVersionInputs = ruleRows.map((row) => ({
        ...row,
        condition:
          row.condition && typeof row.condition === "object" && !Array.isArray(row.condition)
            ? (row.condition as Record<string, unknown>)
            : {},
      }));
      const ruleSetVersion = ruleSetVersionOf(ruleVersionInputs).version;
      const ruleSetGovernance =
        ruleSetVersion === cachedRuleSetVersion
          ? null
          : { version: ruleSetVersion, rules: ruleVersionInputs };

      const assessmentValues: typeof fraudAssessments.$inferInsert = {
        environment,
        subjectType: "qr_payment",
        subjectId: input.subjectId ?? null,
        actorUserId: payerUserId,
        merchantId: input.merchantId ?? null,
        deviceId: input.deviceId ?? null,
        qrId: input.qrId ?? null,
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
        beneficiaryId: trust.counterpartyUserId,
        eventTime,
        windowDefinition: loadedVelocity.windowDefinition,
        aggregateSnapshot,
        aggregateHash,
        featureVectorHash,
        calibratedScore: detection.calibration.calibrated,
        productionProbability: detection.calibration.production,
        calibratorVersion: FRAUD_CALIBRATION_VERSION,
        challengeIntent: detection.challengeIntent,
        thresholdVersion,
        ruleSetVersion,
        decisionAt,
        policySnapshot: {
          modelVersion: detection.modelVersion,
          calibratorVersion: FRAUD_CALIBRATION_VERSION,
          thresholds: detection.thresholds,
          amountBand: detection.amountBand,
          expectedLossProbability: detection.expectedLoss?.expectedLossProbability ?? null,
          costMatrix:
            currency === "DZD"
              ? ({
                  ...(runtimeCostMatrix ?? DEFAULT_FRAUD_COST_MATRIX),
                } as Record<string, number>)
              : null,
          trustSignals: trustSignals as unknown as Record<string, unknown>,
          trustNotes: trust.notes,
          trustReasonCodes: trustReasons.map((reason) => reason.code),
          /** Exact policy-only values the decision consumed (also hashed). */
          policyValues,
          championModelVersion: championVersion,
          championPolicySource: servingPolicy.source,
          championArtifactHash: servingPolicy.artifactHash,
          challengerModelVersion:
            challengerActive && challengerRow ? challengerRow.modelVersion : null,
          challengerKind,
          thresholdVersion,
          ruleSetVersion,
        } as (typeof fraudAssessments.$inferInsert)["policySnapshot"],
      };
      const [assessment] = await tx.insert(fraudAssessments).values(assessmentValues).returning();
      if (!assessment) throw new RiskError("RISK_PERSISTENCE_FAILED", "Assessment was not stored");

      // Shadow decision: recorded after the payment commits, best effort. A
      // shadow write must never fail or hold a payment.
      let shadowDecision: typeof fraudShadowDecisions.$inferInsert | null = null;
      if (challengerRow && challengerActive && challengerThresholds && challengerDecision) {
        const sampleRate =
          typeof challengerRow.metadata?.["shadowSampleRate"] === "number"
            ? (challengerRow.metadata["shadowSampleRate"] as number)
            : SHADOW_SAMPLE_RATE_FALLBACK;
        const draw = shadowDraw([
          challengerRow.modelVersion,
          featureVectorHash,
          decisionAt.toISOString(),
          input.subjectId ?? payerUserId,
        ]);
        if (draw < sampleRate) {
          shadowDecision = {
            id: deterministicUuid(["fraud-shadow", assessment.id, challengerRow.modelVersion]),
            assessmentId: assessment.id,
            championModelVersion: championVersion,
            challengerModelVersion: challengerRow.modelVersion,
            championThresholds: championThresholdRecord,
            challengerThresholds: {
              review: challengerThresholds.review,
              block: challengerThresholds.block,
            },
            championDecision: detection.decision,
            challengerDecision: challengerDecision.decision,
            championScore: detection.score,
            challengerScore: challengerDecision.score,
            featuresHash: featureVectorHash,
            sampleDraw: draw,
          };
        }
      }

      // Decision INPUTS are chained, not just analyst actions.
      await appendDecisionInput(tx, {
        assessmentId: assessment.id,
        subjectId: input.subjectId ?? null,
        actorUserId: payerUserId,
        decision: detection.decision,
        action: detection.action,
        championModelVersion: championVersion,
        challengerModelVersion:
          challengerActive && challengerRow ? challengerRow.modelVersion : null,
        thresholdVersion,
        ruleSetVersion,
        featureVectorHash,
        aggregateHash,
        score: detection.score,
        expectedLossMinor: detection.expectedLoss
          ? toMinor(detection.expectedLoss.chosenCostDzd)
          : null,
        expectedFraudLossMinor: detection.expectedLoss
          ? toMinor(detection.expectedLoss.expectedFraudLossDzd)
          : null,
        decisionAt,
      });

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
      return {
        assessment,
        queueId,
        detection,
        qrVerification,
        reasonCodeStrings,
        shadowDecision,
        thresholdGovernance,
        ruleSetGovernance,
      };
    });
    const { detection, qrVerification, reasonCodeStrings } = persisted;

    // Monitoring side effects run after the payment committed: a slow or
    // failing registry/shadow write must never fail or hold the payment.
    if (persisted.thresholdGovernance) {
      const governance = persisted.thresholdGovernance;
      try {
        await ensureThresholdVersion(database, {
          ...governance,
          at: persisted.assessment.decisionAt,
        });
        cachedThresholdVersion = governance.version;
      } catch {
        // Best effort: the assessment already carries the version string.
      }
    }
    if (persisted.ruleSetGovernance) {
      const governance = persisted.ruleSetGovernance;
      try {
        await ensureRuleSetVersion(database, {
          rules: governance.rules,
          at: persisted.assessment.decisionAt,
        });
        cachedRuleSetVersion = governance.version;
      } catch {
        // Best effort: the assessment already carries the version string.
      }
    }
    if (persisted.shadowDecision) {
      try {
        await database
          .insert(fraudShadowDecisions)
          .values(persisted.shadowDecision)
          .onConflictDoNothing();
      } catch {
        // Best effort: shadow evaluation never gates a real payment.
      }
    }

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
      challengeIntent: detection.challengeIntent,
      reasonCodes: detection.reasonCodes,
      explanations: detection.explanations,
      modelName: detection.modelName,
      modelVersion: detection.modelVersion,
      qrVerification,
    };
  }

  const service = {
    scorePayment,

    /**
     * Read/audit path for one assessment: returns the persisted window
     * definition, aggregate snapshot, calibration, challenge intent and the
     * recomputed hash check. Admin-only, like the analyst queue.
     */
    async getAssessment(
      actor: RiskActor,
      assessmentId: string,
    ): Promise<FraudAssessmentAuditRecord> {
      requireAdmin(actor);
      if (!isUuid(assessmentId)) {
        throw new RiskError("RISK_EVENT_NOT_FOUND", "Fraud assessment was not found");
      }
      const [row] = await database
        .select()
        .from(fraudAssessments)
        .where(eq(fraudAssessments.id, assessmentId))
        .limit(1);
      if (!row) throw new RiskError("RISK_EVENT_NOT_FOUND", "Fraud assessment was not found");
      const policyValues = policyValuesOf(row.aggregateSnapshot);
      const verification = verifyAssessmentReproducibility({
        features: row.features,
        policyValues,
        aggregateSnapshot: row.aggregateSnapshot,
        aggregateHash: row.aggregateHash,
        featureVectorHash: row.featureVectorHash,
      });
      return {
        ...row,
        thresholds: { review: row.reviewThreshold, block: row.blockThreshold },
        policyValues,
        verification,
      };
    },

    /**
     * Admin view of the runtime fraud policy: the cost matrix actually in
     * force (validated), its source, and the reconciled operating points from
     * the in-repo calibration report.
     */
    async getPolicyConfig(actor: RiskActor) {
      requireAdmin(actor);
      const [row] = await database
        .select()
        .from(fraudPolicyConfig)
        .where(eq(fraudPolicyConfig.id, "default"))
        .limit(1);
      const stored = (row?.costMatrix ?? {}) as Partial<FraudCostMatrix>;
      const hasOverrides = Object.keys(stored).length > 0;
      return {
        source: hasOverrides ? ("database" as const) : ("default" as const),
        effective: hasOverrides ? validateFraudCostMatrix(stored) : DEFAULT_FRAUD_COST_MATRIX,
        defaults: DEFAULT_FRAUD_COST_MATRIX,
        overrides: stored as Record<string, number>,
        notes: row?.notes ?? null,
        updatedAt: row?.updatedAt ?? null,
        updatedBy: row?.updatedBy ?? null,
        modelVersion: FRAUD_MODEL_VERSION,
        thresholds: FRAUD_THRESHOLDS,
        operatingPoints: {
          published: FRAUD_CALIBRATION.reconciliation.published,
          capacityReview: FRAUD_CALIBRATION.reconciliation.capacityReview,
          expectedCostReview: FRAUD_CALIBRATION.reconciliation.expectedCostReviewAtPrevalence,
          expectedCostBlock: FRAUD_CALIBRATION.reconciliation.expectedCostBlockAtPrevalence,
          keptForServing: FRAUD_CALIBRATION.reconciliation.keptForServing,
          reconciliation: FRAUD_CALIBRATION.reconciliation.why,
        },
      };
    },

    /** Replace the runtime cost-matrix overrides (validated, audited). */
    async updatePolicyConfig(
      actor: RiskActor,
      input: { costMatrix?: Partial<FraudCostMatrix> | null; notes?: string | null },
    ) {
      const admin = requireAdmin(actor);
      const validated =
        input.costMatrix === undefined || input.costMatrix === null
          ? {}
          : validateFraudCostMatrix(input.costMatrix);
      const notes = input.notes?.trim() ? input.notes.trim() : null;
      return await database.transaction(async (tx) => {
        await tx
          .insert(fraudPolicyConfig)
          .values({
            id: "default",
            costMatrix: validated as Record<string, number>,
            notes,
            updatedBy: admin.userId,
            updatedAt: now(),
          })
          .onConflictDoUpdate({
            target: fraudPolicyConfig.id,
            set: {
              costMatrix: validated as Record<string, number>,
              notes,
              updatedBy: admin.userId,
              updatedAt: now(),
            },
          });
        await auditRecord({
          actorUserId: admin.userId,
          action: "fraud.policy_config_updated",
          entityType: "fraud_policy_config",
          entityId: "default",
          meta: { costMatrix: validated, notes },
        });
        return await service.getPolicyConfig(admin);
      });
    },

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
      requireQueueReader(actor);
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
      requireQueueReader(actor);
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
      const decider = requireQueueDecider(actor);
      return await database.transaction(async (tx) => {
        const row = await loadQueueRow(tx, input.queueId, true);
        if (row.status !== "pending") {
          throw new RiskError("RISK_QUEUE_CONFLICT", "Only pending items can be claimed");
        }
        if (row.assignedAnalystId && row.assignedAnalystId !== decider.userId) {
          throw new RiskError("RISK_QUEUE_CONFLICT", "This item is assigned to another analyst");
        }
        const [updated] = await tx
          .update(analystQueue)
          .set({
            status: "in_review",
            assignedAnalystId: decider.userId,
            assignedAt: now(),
            updatedAt: now(),
          })
          .where(eq(analystQueue.id, row.id))
          .returning();
        await appendDecision(tx, {
          queueId: row.id,
          txnId: row.txnId,
          actorType: decider.role === "superAdmin" ? "supervisor" : "analyst",
          actorId: decider.userId,
          action: "claim",
          fromStatus: row.status,
          toStatus: "in_review",
          dispositionBefore: row.disposition,
          dispositionAfter: row.disposition,
          scoreSnapshot: row.score,
        });
        await auditRecord({
          actorUserId: decider.userId,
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
      const assigner = requireQueueAssigner(actor);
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
          actorId: assigner.userId,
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
      const decider = requireQueueDecider(actor);
      return await database.transaction(async (tx) => {
        const row = await loadQueueRow(tx, input.queueId, true);
        if (row.status !== "in_review") {
          throw new RiskError("RISK_QUEUE_CONFLICT", "Only in-review items can be released");
        }
        if (row.assignedAnalystId !== decider.userId && decider.role !== "superAdmin") {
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
          actorId: decider.userId,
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
      const decider = requireQueueDecider(actor);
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
        if (row.assignedAnalystId !== decider.userId && decider.role !== "superAdmin") {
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
            analystId: simulated ? null : decider.userId,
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
            : decider.role === "superAdmin"
              ? "supervisor"
              : "analyst",
          actorId: simulated ? `simulator:${decider.userId}` : decider.userId,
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
          actorUserId: decider.userId,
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
      const decider = requireQueueDecider(actor);
      const reasonCodes = normalizeReasonCodes(input.reasonCodes);
      const notes = normalizeNotes(input.notes);
      return await database.transaction(async (tx) => {
        const row = await loadQueueRow(tx, input.queueId, true);
        if (!OPEN_STATUSES.includes(row.status as (typeof OPEN_STATUSES)[number])) {
          throw new RiskError("RISK_QUEUE_CONFLICT", "Only open items can be escalated");
        }
        if (row.assignedAnalystId !== decider.userId && decider.role !== "superAdmin") {
          throw new RiskError("RISK_FORBIDDEN", "Only the assigned analyst can escalate this item");
        }
        const decidedAt = now();
        const [updated] = await tx
          .update(analystQueue)
          .set({
            status: "escalated",
            disposition: "escalated",
            dispositionSource: "analyst",
            analystId: decider.userId,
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
          actorType: decider.role === "superAdmin" ? "supervisor" : "analyst",
          actorId: decider.userId,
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
      const decider = requireQueueDecider(actor);
      const notes = normalizeNotes(input.notes);
      return await database.transaction(async (tx) => {
        const row = await loadQueueRow(tx, input.queueId, true);
        if (row.status !== "decided" && row.status !== "escalated" && row.status !== "expired") {
          throw new RiskError("RISK_QUEUE_CONFLICT", "Only closed items can be reopened");
        }
        if (row.analystId && row.analystId !== decider.userId && decider.role !== "superAdmin") {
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
            assignedAnalystId: decider.userId,
            assignedAt: now(),
            notes: notes ?? row.notes,
            updatedAt: now(),
          })
          .where(eq(analystQueue.id, row.id))
          .returning();
        await appendDecision(tx, {
          queueId: row.id,
          txnId: row.txnId,
          actorType: decider.role === "superAdmin" ? "supervisor" : "analyst",
          actorId: decider.userId,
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
      const supervisor = requireQueueOverrider(actor);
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
      const overrider = requireQueueOverrider(actor);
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
          actorId: overrider.userId,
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

    /** Page through the append-only decision-INPUT chain, newest first. */
    async listDecisionAudit(
      actor: RiskActor,
      input: { limit?: number; cursor?: string } = {},
    ): Promise<{
      items: (DecisionInputRecord & { createdAt: Date })[];
      nextCursor: string | null;
    }> {
      requireAdmin(actor);
      const limit = Math.min(Math.max(input.limit ?? QUEUE_PAGE_LIMIT, 1), 100);
      const conditions = [];
      if (input.cursor) {
        const [iso, id] = input.cursor.split("|");
        const at = iso ? new Date(iso) : null;
        if (at && !Number.isNaN(at.getTime()) && id) {
          conditions.push(
            sql`((${fraudDecisionAudit.decisionAt}, ${fraudDecisionAudit.id}) < (${at}, ${id}) OR (${fraudDecisionAudit.decisionAt} < ${at}))`,
          );
        }
      }
      const rows = await database
        .select()
        .from(fraudDecisionAudit)
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(fraudDecisionAudit.decisionAt), desc(fraudDecisionAudit.id))
        .limit(limit + 1);
      const items = rows.slice(0, limit);
      const last = items.at(-1);
      return {
        items,
        nextCursor:
          rows.length > limit && last ? `${last.decisionAt.toISOString()}|${last.id}` : null,
      };
    },

    /**
     * Recompute both hash chains: the analyst-action chain and the model
     * decision-INPUT chain. Exposed as an API procedure and run by the
     * monitoring job, so verification is an operational routine, not only a
     * test. Paged and capped explicitly: `truncated` says the cap stopped the
     * walk before the chain end.
     */
    async verifyAuditChains(
      actor: RiskActor,
      options: { maxEntries?: number; batchSize?: number } = {},
    ): Promise<{
      analyst: {
        valid: boolean;
        index: number | null;
        entryId: string | null;
        violation: string | null;
      };
      decisionInputs: {
        valid: boolean;
        index: number | null;
        entryId: string | null;
        violation: string | null;
        checked: number;
      };
      chainLength: { analyst: number; decisionInputs: number };
      truncated: boolean;
    }> {
      requireAdmin(actor);
      const maxEntries = Math.min(
        Math.max(Math.trunc(options.maxEntries ?? CHAIN_VERIFY_MAX_ENTRIES), 1),
        1_000_000,
      );
      const batchSize = Math.min(
        Math.max(Math.trunc(options.batchSize ?? CHAIN_VERIFY_BATCH_SIZE), 1),
        10_000,
      );
      const [analyst, decisionInputs] = await Promise.all([
        verifyAnalystPages(maxEntries, batchSize),
        verifyDecisionInputPages(maxEntries, batchSize),
      ]);
      return {
        analyst: {
          valid: analyst.valid,
          index: analyst.index,
          entryId: analyst.entryId,
          violation: analyst.violation,
        },
        decisionInputs: {
          valid: decisionInputs.valid,
          index: decisionInputs.index,
          entryId: decisionInputs.entryId,
          violation: decisionInputs.violation,
          checked: decisionInputs.checked,
        },
        chainLength: { analyst: analyst.checked, decisionInputs: decisionInputs.checked },
        truncated: analyst.truncated || decisionInputs.truncated,
      };
    },

    async getMetrics(actor: RiskActor, input: { days?: number } = {}): Promise<FraudMetrics> {
      requireAdmin(actor);
      const windowDays = Math.min(Math.max(input.days ?? 30, METRICS_MIN_DAYS), METRICS_MAX_DAYS);
      const nowAt = now();
      const from = new Date(nowAt.getTime() - windowDays * 24 * HOUR_MS);
      const maturityDays = DEFAULT_LABEL_MATURITY_DAYS;
      const matureBefore = maturityCutoff(nowAt, maturityDays);

      const [assessmentRow] = await database
        .select({
          total: sql<number>`count(*)::int`,
          approve: sql<number>`count(*) filter (where ${fraudAssessments.decision} = 'approve')::int`,
          review: sql<number>`count(*) filter (where ${fraudAssessments.decision} = 'review')::int`,
          block: sql<number>`count(*) filter (where ${fraudAssessments.decision} = 'block')::int`,
          challenge: sql<number>`count(*) filter (where ${fraudAssessments.action} = 'challenge')::int`,
          hold: sql<number>`count(*) filter (where ${fraudAssessments.action} = 'hold')::int`,
        })
        .from(fraudAssessments)
        .where(gte(fraudAssessments.createdAt, from));
      const assessmentCounts = {
        total: assessmentRow?.total ?? 0,
        approve: assessmentRow?.approve ?? 0,
        review: assessmentRow?.review ?? 0,
        block: assessmentRow?.block ?? 0,
        challenge: assessmentRow?.challenge ?? 0,
        hold: assessmentRow?.hold ?? 0,
      };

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
        .select({
          decided: sql<number>`count(*)::int`,
          avgDecisionHours: sql<
            number | null
          >`avg(extract(epoch from ${analystQueue.decidedAt} - ${analystQueue.flaggedAt}) / 3600)::double precision`,
          avgFraudConfirmationHours: sql<
            number | null
          >`(avg(extract(epoch from ${analystQueue.decidedAt} - ${analystQueue.flaggedAt}) / 3600) filter (where ${analystQueue.disposition} = 'confirmed_fraud' and ${analystQueue.dispositionSource} = 'analyst'))::double precision`,
        })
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

      // Maturity only applies to decided human training labels; the boundary
      // is inclusive, so a label decided exactly maturityDays ago is mature.
      const [maturityRow] = await database
        .select({
          mature: sql<number>`count(*) filter (where ${analystQueue.decidedAt} <= ${matureBefore})::int`,
          immature: sql<number>`count(*) filter (where ${analystQueue.decidedAt} > ${matureBefore})::int`,
        })
        .from(analystQueue)
        .where(
          and(
            decidedWindow,
            eq(analystQueue.dispositionSource, "analyst"),
            inArray(analystQueue.disposition, ["confirmed_fraud", "legitimate"]),
          ),
        );

      // Money is aggregated in two separate queries and merged in TypeScript:
      // joining queue rows into the assessment sums would fan them out. Every
      // amount stays an integer minor unit and currencies are never summed.
      const assessmentMoneyRows = await database
        .select({
          currency: fraudAssessments.currency,
          assessedVolumeMinor: sql<number>`coalesce(sum(${fraudAssessments.amountMinor}), 0)::bigint`,
          blockedVolumeMinor: sql<number>`coalesce(sum(${fraudAssessments.amountMinor}) filter (where ${fraudAssessments.decision} = 'block'), 0)::bigint`,
          expectedLossMinor: sql<number>`coalesce(sum(${fraudAssessments.expectedLossMinor}), 0)::bigint`,
        })
        .from(fraudAssessments)
        .where(and(gte(fraudAssessments.createdAt, from), isNotNull(fraudAssessments.currency)))
        .groupBy(fraudAssessments.currency);

      const dispositionMoneyRows = await database
        .select({
          currency: fraudAssessments.currency,
          confirmedFraudMinor: sql<number>`coalesce(sum(${fraudAssessments.amountMinor}) filter (where ${analystQueue.disposition} = 'confirmed_fraud'), 0)::bigint`,
          blockedLegitimateMinor: sql<number>`coalesce(sum(${fraudAssessments.amountMinor}) filter (where ${fraudAssessments.decision} = 'block' and ${analystQueue.disposition} = 'legitimate'), 0)::bigint`,
        })
        .from(analystQueue)
        .innerJoin(fraudAssessments, eq(analystQueue.assessmentId, fraudAssessments.id))
        .where(
          and(
            gte(fraudAssessments.createdAt, from),
            inArray(analystQueue.disposition, ["confirmed_fraud", "legitimate"]),
          ),
        )
        .groupBy(fraudAssessments.currency);

      const dispositions = summarizeDispositions(dispositionRows);
      const oldest = openRow?.oldest ? new Date(openRow.oldest) : null;

      return {
        windowDays,
        assessments: { ...assessmentCounts, ...assessmentRates(assessmentCounts) },
        queue: {
          open: openRow?.open ?? 0,
          decided: decidedRow?.decided ?? 0,
          escalated: openRow?.escalated ?? 0,
          oldestOpenAgeHours: oldest
            ? Math.round(((nowAt.getTime() - oldest.getTime()) / HOUR_MS) * 10) / 10
            : null,
          avgDecisionHours: decidedRow?.avgDecisionHours ?? null,
          avgFraudConfirmationHours: decidedRow?.avgFraudConfirmationHours ?? null,
        },
        human: {
          ...dispositions.human,
          precisionAtReview: dispositions.precisionAtReview,
          confirmationRate: dispositions.confirmationRate,
          falsePositiveRate: dispositions.falsePositiveRate,
        },
        labelMaturity: maturitySummary(
          { mature: maturityRow?.mature ?? 0, immature: maturityRow?.immature ?? 0 },
          maturityDays,
        ),
        money: {
          byCurrency: mergeMoneyByCurrency(
            assessmentMoneyRows.map((row) => ({
              currency: row.currency,
              assessedVolumeMinor: Number(row.assessedVolumeMinor),
              blockedVolumeMinor: Number(row.blockedVolumeMinor),
              expectedLossMinor: Number(row.expectedLossMinor),
            })),
            dispositionMoneyRows.map((row) => ({
              currency: row.currency,
              confirmedFraudMinor: Number(row.confirmedFraudMinor),
              blockedLegitimateMinor: Number(row.blockedLegitimateMinor),
            })),
          ),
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
