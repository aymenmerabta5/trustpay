import { and, eq, gte, sql } from "drizzle-orm";
import type { FraudCaseItemRecord, FraudCaseRecord } from "@repo/services/risk";
import type {
  RiskActionType,
  RiskAgentRunRecord,
  RiskControlService,
  RiskControlState,
  RiskControlStore,
  RiskTargetType,
} from "@repo/services/risk/agents";
import type { RiskAgentToolInput } from "./schemas";

// Dispatch layer of the internal risk agent tool gateway. Every handler is
// scoped to one resolved run and returns an already-redacted projection: raw
// payer/device/merchant/beneficiary identifiers and analyst notes never leave
// this module. Policy enforcement (tier, kill switch, budget) stays in
// `gateway.ts`; the read-only fraud/case services are loaded lazily so a
// rejected or write-only call never touches the database.

const AGENT_ACTOR = { userId: "system:risk-agent", role: "analyst" } as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_REASON_CODES = 20;
const MAX_TOP_REASONS = 5;
const MAX_CASE_ITEMS = 50;
const MAX_TEXT = 200;
const DEFAULT_ENTITY_WINDOW_DAYS = 7;

/** Case-level target types a Tier 3 sweep may propose actions against. */
export const TIER3_CASE_LEVEL_TARGET_TYPES: readonly string[] = ["queue", "case", "task"];

/** Typed, already-safe tool failure; `message` is returned to the harness. */
export class RiskToolError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = "RiskToolError";
    this.code = code;
    this.status = status;
  }
}

// --- Small redaction helpers ---------------------------------------------

function toIso(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function clampText(value: string, max = MAX_TEXT): string {
  const collapsed = value.replace(/\s+/g, " ").trim();
  return collapsed.length > max ? `${collapsed.slice(0, max)}…` : collapsed;
}

function finiteNumber(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function stringList(value: unknown, max: number, textMax = 80): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === "string")
    .slice(0, max)
    .map((entry) => clampText(entry, textMax));
}

function reasonSummaries(
  value: unknown,
  max: number,
): { code: string; label: string; source: string; contribution: number }[] {
  if (!Array.isArray(value)) return [];
  const out: { code: string; label: string; source: string; contribution: number }[] = [];
  for (const entry of value.slice(0, max)) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.code !== "string") continue;
    out.push({
      code: clampText(record.code, 80),
      label: typeof record.label === "string" ? clampText(record.label, 120) : "",
      source: typeof record.source === "string" ? clampText(record.source, 40) : "",
      contribution: finiteNumber(record.contribution) ?? 0,
    });
  }
  return out;
}

function instantOf(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== "string" || value.trim() === "") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// --- Run scope -----------------------------------------------------------

function scopeString(scope: Record<string, unknown>, key: string): string | null {
  const value = scope[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function scopedQueueIds(run: RiskAgentRunRecord): Set<string> {
  const ids = new Set<string>();
  if (run.subjectType === "queue" && run.subjectId) ids.add(run.subjectId);
  const scopeQueueId = scopeString(run.scope, "queueId");
  if (scopeQueueId) ids.add(scopeQueueId);
  return ids;
}

function scopedCaseKeys(run: RiskAgentRunRecord): Set<string> {
  const keys = new Set<string>();
  if (run.subjectType === "case" && run.subjectId) keys.add(run.subjectId);
  const scopeCaseKey = scopeString(run.scope, "caseKey");
  if (scopeCaseKey) keys.add(scopeCaseKey);
  return keys;
}

/**
 * Confused-deputy guard (plan §11.1): a Tier 2 run may only read its own queue
 * item/case (or the two linked to each other); a Tier 3 run is bounded by its
 * sweep window. Throws `RiskToolError` before anything is returned.
 */
export function assertRunSubjectInScope(
  run: RiskAgentRunRecord,
  subject: {
    queueId?: string | null;
    caseKey?: string | null;
    caseQueueIds?: readonly string[];
    at?: Date | null;
  },
): void {
  if (run.tier === "tier3") {
    const windowStart = instantOf(run.scope.windowStart);
    const windowEnd = instantOf(run.scope.windowEnd);
    if (windowStart && windowEnd && subject.at) {
      if (
        subject.at.getTime() < windowStart.getTime() ||
        subject.at.getTime() > windowEnd.getTime()
      ) {
        throw new RiskToolError(
          "RISK_ACTION_NOT_ALLOWED",
          "The subject is outside this sweep window",
          403,
        );
      }
    }
    return;
  }

  const allowedQueueIds = scopedQueueIds(run);
  const allowedCaseKeys = scopedCaseKeys(run);
  const caseQueueIds = subject.caseQueueIds ?? [];
  const queueId = subject.queueId ?? null;
  const caseKey = subject.caseKey ?? null;

  const queueAllowed =
    queueId !== null &&
    (allowedQueueIds.has(queueId) || (caseKey !== null && allowedCaseKeys.has(caseKey)));
  const caseAllowed =
    caseKey !== null &&
    (allowedCaseKeys.has(caseKey) || caseQueueIds.some((id) => allowedQueueIds.has(id)));

  if (!queueAllowed && !caseAllowed) {
    throw new RiskToolError(
      "RISK_ACTION_NOT_ALLOWED",
      "The requested subject is outside this run's scope",
      403,
    );
  }
}

/** Same guard for proposed action targets (Tier 3 stays case-level). */
export function assertActionTargetInScope(
  run: RiskAgentRunRecord,
  targetType: string,
  targetId: string,
): void {
  if (run.tier === "tier3") {
    if (!TIER3_CASE_LEVEL_TARGET_TYPES.includes(targetType)) {
      throw new RiskToolError(
        "RISK_ACTION_NOT_ALLOWED",
        "Tier 3 may only propose case-level actions",
        403,
      );
    }
    return;
  }
  const allowedQueueIds = scopedQueueIds(run);
  const allowedCaseKeys = scopedCaseKeys(run);
  if (targetType === "queue" && !allowedQueueIds.has(targetId)) {
    throw new RiskToolError(
      "RISK_ACTION_NOT_ALLOWED",
      "The target is outside this run's scope",
      403,
    );
  }
  if (targetType === "case" && !allowedCaseKeys.has(targetId)) {
    throw new RiskToolError(
      "RISK_ACTION_NOT_ALLOWED",
      "The target is outside this run's scope",
      403,
    );
  }
}

// --- Lazy database-backed reads ------------------------------------------

async function loadCaseRuntime() {
  const [database, risk] = await Promise.all([
    import("@repo/database"),
    import("@repo/services/risk"),
  ]);
  return {
    db: database.db,
    fraudCases: database.fraudCases,
    fraudCaseItems: database.fraudCaseItems,
    fraud: risk.createFraudService(),
    getPersistedCase: risk.getPersistedCase,
    listFraudCaseItems: risk.listFraudCaseItems,
    caseStoreUnavailable: risk.CaseStoreUnavailableError,
    maskIdentifier: risk.maskIdentifier,
  };
}

type CaseRuntime = Awaited<ReturnType<typeof loadCaseRuntime>>;

function projectQueue(
  item: Awaited<ReturnType<CaseRuntime["fraud"]["getQueueItem"]>>,
  maskIdentifier: (value: string) => string,
) {
  return {
    // Internal references stay readable: they are UUIDs, never PII.
    id: item.id,
    assessmentId: item.assessmentId,
    status: item.status,
    priority: item.priority,
    score: item.score,
    decision: item.decision,
    recommendedAction: item.recommendedAction,
    amountBand: item.amountBand,
    expectedLossMinor: item.expectedLossMinor,
    thresholdReview: item.thresholdReview,
    thresholdBlock: item.thresholdBlock,
    amountMinor: item.amountMinor,
    currency: item.currency,
    reasonCodes: stringList(item.reasonCodes, MAX_REASON_CODES),
    flaggedAt: toIso(item.flaggedAt),
    slaDueAt: toIso(item.slaDueAt),
    updatedAt: toIso(item.updatedAt),
    disposition: item.disposition,
    dispositionSource: item.dispositionSource,
    dispositionReasonCodes: stringList(item.dispositionReasonCodes, MAX_REASON_CODES),
    decidedAt: toIso(item.decidedAt),
    finalLabel: item.finalLabel,
    // Identifiers are masked; analyst notes (free text, possible PII) are not returned.
    assignedAnalystId: item.assignedAnalystId ? maskIdentifier(item.assignedAnalystId) : null,
    analystId: item.analystId ? maskIdentifier(item.analystId) : null,
    payerUserId: item.payerUserId ? maskIdentifier(item.payerUserId) : null,
    merchantId: item.merchantId ? maskIdentifier(item.merchantId) : null,
    deviceId: item.deviceId ? maskIdentifier(item.deviceId) : null,
    ipAddress: item.ipAddress ? maskIdentifier(item.ipAddress) : null,
  };
}

function projectCase(
  record: FraudCaseRecord,
  items: FraudCaseItemRecord[],
  maskIdentifier: (value: string) => string,
) {
  return {
    caseKey: record.caseKey,
    // The entity hash is already one-way; the raw entity identifier is not stored here.
    entityKind: record.entityKind,
    entityHash: record.entityHash,
    status: record.status,
    priority: record.priority,
    expectedLossMinor: record.expectedLossMinor,
    itemCount: record.itemCount,
    oldestFlaggedAt: toIso(record.oldestFlaggedAt),
    slaDueAt: toIso(record.slaDueAt),
    claimedAt: toIso(record.claimedAt),
    closedAt: toIso(record.closedAt),
    disposition: record.disposition,
    assignedAnalystId: record.assignedAnalystId ? maskIdentifier(record.assignedAnalystId) : null,
    topReasons: reasonSummaries(record.topReasons, MAX_TOP_REASONS),
    createdAt: toIso(record.createdAt),
    updatedAt: toIso(record.updatedAt),
    items: items.slice(0, MAX_CASE_ITEMS).map((item) => ({
      queueId: item.queueId,
      txnId: maskIdentifier(item.txnId),
      queueStatus: item.queueStatus,
      topReasons: reasonSummaries(item.topReasons, 3),
      addedAt: toIso(item.addedAt),
    })),
  };
}

async function readCase(run: RiskAgentRunRecord, input: RiskAgentToolInput["risk_get_case"]) {
  const runtime = await loadCaseRuntime();
  const queueId = input.queueId ?? null;
  let caseKey = input.caseKey ?? null;
  let queueItem: Awaited<ReturnType<CaseRuntime["fraud"]["getQueueItem"]>> | null = null;

  if (queueId) {
    queueItem = await runtime.fraud.getQueueItem(AGENT_ACTOR, queueId);
    if (!caseKey) {
      const linked = await runtime.db
        .select({ caseKey: runtime.fraudCases.caseKey })
        .from(runtime.fraudCaseItems)
        .innerJoin(runtime.fraudCases, eq(runtime.fraudCaseItems.caseId, runtime.fraudCases.id))
        .where(eq(runtime.fraudCaseItems.queueId, queueId))
        .limit(1);
      caseKey = linked[0]?.caseKey ?? null;
    }
  }

  let caseRecord = null;
  let caseItems: Awaited<ReturnType<CaseRuntime["listFraudCaseItems"]>> = [];
  if (caseKey) {
    try {
      caseRecord = await runtime.getPersistedCase(runtime.db, caseKey);
      if (caseRecord) caseItems = await runtime.listFraudCaseItems(runtime.db, caseKey);
    } catch (error) {
      if (!(error instanceof runtime.caseStoreUnavailable)) throw error;
    }
  }

  assertRunSubjectInScope(run, {
    queueId,
    caseKey,
    caseQueueIds: caseItems.map((item) => item.queueId),
    at: queueItem?.flaggedAt ?? caseRecord?.updatedAt ?? null,
  });

  return {
    queue: queueItem ? projectQueue(queueItem, runtime.maskIdentifier) : null,
    // The shipped decision log is admin-only, so the analyst-safe decision
    // projection is the queue row itself (disposition, source, reasons, time).
    decisions: queueItem
      ? [
          {
            disposition: queueItem.disposition,
            dispositionSource: queueItem.dispositionSource,
            reasonCodes: stringList(queueItem.dispositionReasonCodes, MAX_REASON_CODES),
            decidedAt: toIso(queueItem.decidedAt),
            finalLabel: queueItem.finalLabel,
          },
        ]
      : [],
    case: caseRecord ? projectCase(caseRecord, caseItems, runtime.maskIdentifier) : null,
    linkedCaseKeys: caseKey ? [caseKey] : [],
  };
}

async function readEntityLinks(input: RiskAgentToolInput["risk_get_entity_links"]) {
  const runtime = await loadCaseRuntime();
  const windowDays = input.windowDays ?? DEFAULT_ENTITY_WINDOW_DAYS;
  const windowStart = new Date(Date.now() - windowDays * DAY_MS);
  const where = and(
    eq(runtime.fraudCases.entityKind, input.entityType),
    eq(runtime.fraudCases.entityHash, input.entityHash),
    gte(runtime.fraudCases.updatedAt, windowStart),
  );

  const [caseAggregate] = await runtime.db
    .select({
      caseCount: sql<number>`count(distinct ${runtime.fraudCases.caseKey})::int`,
      itemCount: sql<number>`coalesce(sum(${runtime.fraudCases.itemCount}), 0)::int`,
      expectedLossMinor: sql<string>`coalesce(sum(${runtime.fraudCases.expectedLossMinor}), 0)::bigint`,
      oldestFlaggedAt: sql<Date | null>`min(${runtime.fraudCases.oldestFlaggedAt})`,
      latestUpdatedAt: sql<Date | null>`max(${runtime.fraudCases.updatedAt})`,
    })
    .from(runtime.fraudCases)
    .where(where);

  const [itemAggregate] = await runtime.db
    .select({
      queueItemCount: sql<number>`count(distinct ${runtime.fraudCaseItems.queueId})::int`,
    })
    .from(runtime.fraudCaseItems)
    .innerJoin(runtime.fraudCases, eq(runtime.fraudCaseItems.caseId, runtime.fraudCases.id))
    .where(where);

  // Aggregates only: counts, totals and time bounds, never a case key or raw id.
  return {
    entityType: input.entityType,
    entityHash: input.entityHash,
    windowDays,
    windowStart: windowStart.toISOString(),
    caseCount: Number(caseAggregate?.caseCount ?? 0),
    queueItemCount: Number(itemAggregate?.queueItemCount ?? 0),
    itemCount: Number(caseAggregate?.itemCount ?? 0),
    expectedLossMinor: Number(caseAggregate?.expectedLossMinor ?? 0),
    oldestFlaggedAt: toIso(caseAggregate?.oldestFlaggedAt),
    latestUpdatedAt: toIso(caseAggregate?.latestUpdatedAt),
  };
}

function projectControlState(state: RiskControlState) {
  return {
    agentsEnabled: state.agentsEnabled,
    tier2Enabled: state.tier2Enabled,
    tier3Enabled: state.tier3Enabled,
    actionsEnabled: state.actionsEnabled,
    autoDispatchEnabled: state.autoDispatchEnabled,
    maxConcurrentRuns: state.maxConcurrentRuns,
    maxRunsPerHour: state.maxRunsPerHour,
    dailyBudgetMinor: state.dailyBudgetMinor,
    spentTodayMinor: state.spentTodayMinor,
    version: state.version,
    updatedAt: state.updatedAt.toISOString(),
  };
}

async function readPolicy(store: RiskControlStore, input: RiskAgentToolInput["risk_get_policy"]) {
  const state = await store.getState();
  const risk = await import("@repo/services/risk");
  const amountDzd = input.amountMinor === undefined ? null : input.amountMinor / 100;
  // Policy projection only: thresholds, amount bands and the cost matrix.
  // The full rule set is operator configuration and is not dumped to the agent.
  return {
    currency: "DZD",
    control: projectControlState(state),
    costMatrix: { ...risk.DEFAULT_FRAUD_COST_MATRIX },
    amountBands: risk.FRAUD_AMOUNT_BANDS.map((band) => ({ ...band })),
    thresholds: {
      base: { ...risk.FRAUD_THRESHOLDS },
      forAmount:
        amountDzd === null ? null : risk.thresholdsForAmount(risk.FRAUD_THRESHOLDS, amountDzd),
      amountBand: amountDzd === null ? null : risk.amountBandFor(amountDzd).band,
    },
    amountMinor: input.amountMinor ?? null,
  };
}

// --- Action --------------------------------------------------------------

export interface RiskToolActionDependencies {
  service: RiskControlService;
  store: RiskControlStore;
}

/**
 * One handler per allowlisted tool. Callers must already have resolved the
 * active run and enforced the tier/control/budget policy.
 */
export function createRiskToolActions(dependencies: RiskToolActionDependencies) {
  const { service, store } = dependencies;

  return {
    async getCase(run: RiskAgentRunRecord, input: RiskAgentToolInput["risk_get_case"]) {
      return await readCase(run, input);
    },

    async getEntityLinks(input: RiskAgentToolInput["risk_get_entity_links"]) {
      return await readEntityLinks(input);
    },

    async getPolicy(input: RiskAgentToolInput["risk_get_policy"]) {
      return await readPolicy(store, input);
    },

    async proposeAction(run: RiskAgentRunRecord, input: RiskAgentToolInput["risk_propose_action"]) {
      const result = await service.proposeAction({
        runId: run.id,
        actionType: input.actionType as RiskActionType,
        targetType: input.targetType as RiskTargetType,
        targetId: input.targetId,
        payload: input.payload,
        rationale: input.rationale,
      });
      return {
        actionId: result.action.id,
        actionType: result.action.actionType,
        targetType: result.action.targetType,
        targetId: result.action.targetId,
        status: result.action.status,
        riskLevel: result.action.riskLevel,
        reversibility: result.action.reversibility,
        approvalRequired: result.action.approvalRequired,
        created: result.created,
        expiresAt: result.action.expiresAt.toISOString(),
      };
    },

    async requestHuman(run: RiskAgentRunRecord, input: RiskAgentToolInput["risk_request_human"]) {
      // `request_human` is a registered action (target type `task`), so it uses
      // the same proposal ledger as every other action instead of a second path.
      const result = await service.proposeAction({
        runId: run.id,
        actionType: "request_human",
        targetType: "task",
        targetId: run.subjectId ?? run.id,
        payload: { reason: input.reason, questions: input.questions ?? [] },
        rationale: input.reason,
      });
      return {
        taskId: result.action.id,
        status: result.action.status,
        created: result.created,
        questions: input.questions ?? [],
      };
    },

    async completeRun(run: RiskAgentRunRecord, input: RiskAgentToolInput["risk_complete_run"]) {
      const completed = await service.completeRun({
        runId: run.id,
        outcome: { schemaVersion: input.outcomeSchemaVersion, ...input.outcome },
        summary: input.summary,
      });
      return {
        runId: completed.id,
        status: completed.status,
        completedAt: toIso(completed.completedAt),
        outcomeSchemaVersion: input.outcomeSchemaVersion,
      };
    },
  };
}

export type RiskToolActions = ReturnType<typeof createRiskToolActions>;
