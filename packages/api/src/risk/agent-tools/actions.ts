import { and, eq, gte, inArray, sql } from "drizzle-orm";
import type { FraudCaseItemRecord, FraudCaseRecord } from "@repo/services/risk";
import type {
  RiskActionType,
  RiskAgentRunRecord,
  RiskControlService,
  RiskControlState,
  RiskControlStore,
  RiskTargetType,
} from "@repo/services/risk/agents";
import { validateRiskRunOutcome, type RiskAgentToolInput } from "./schemas";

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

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

function sweepWindow(run: RiskAgentRunRecord): { start: Date | null; end: Date | null } {
  return { start: instantOf(run.scope.windowStart), end: instantOf(run.scope.windowEnd) };
}

function sweepFilters(run: RiskAgentRunRecord): Record<string, unknown> {
  return isRecord(run.scope.filters) ? run.scope.filters : {};
}

function notInScope(message: string): RiskToolError {
  return new RiskToolError("RISK_ACTION_NOT_ALLOWED", message, 403);
}

/** Target facts a resolver proves from the owning case/queue/wallet/run. */
export interface ResolvedRiskActionTarget {
  caseKeys: readonly string[];
  queueIds: readonly string[];
  /** Most relevant instant for the sweep-window check. */
  at: Date | null;
  /** Every status that may represent the target (case and queue). */
  statuses: readonly string[];
  entityKinds: readonly string[];
}

export type RiskActionTargetResolver = (
  targetType: string,
  targetId: string,
) => Promise<ResolvedRiskActionTarget | null>;

function assertWithinSweepWindow(
  run: RiskAgentRunRecord,
  at: Date | null,
  options: { strict: boolean },
): void {
  const { start, end } = sweepWindow(run);
  if (!start || !end) {
    if (options.strict) {
      throw notInScope("The sweep window is unavailable; the target cannot be proven in scope");
    }
    return;
  }
  if (!at) {
    if (options.strict) {
      throw notInScope("The target has no resolvable timestamp inside the sweep window");
    }
    return;
  }
  if (at.getTime() < start.getTime() || at.getTime() > end.getTime()) {
    throw notInScope("The target is outside this sweep window");
  }
}

/**
 * A Tier 3 filter is a scope constraint: the target must match every filter
 * the run was created with. Pagination keys (`limit`, `ordering`) do not
 * constrain identity, and an unknown filter is rejected because it cannot be
 * verified.
 */
function assertWithinSweepFilters(
  run: RiskAgentRunRecord,
  target: { statuses?: readonly string[]; entityKinds?: readonly string[] },
): void {
  for (const [key, value] of Object.entries(sweepFilters(run))) {
    if (value === undefined || value === null) continue;
    if (key === "statuses") {
      const wanted = Array.isArray(value) ? value.filter((entry) => typeof entry === "string") : [];
      if (wanted.length === 0) continue;
      const known = target.statuses ?? [];
      if (!known.some((status) => wanted.includes(status))) {
        throw notInScope("The target status is outside this sweep's filters");
      }
      continue;
    }
    if (key === "entityTypes") {
      const wanted = Array.isArray(value) ? value.filter((entry) => typeof entry === "string") : [];
      if (wanted.length === 0) continue;
      const known = target.entityKinds ?? [];
      if (!known.some((kind) => wanted.includes(kind))) {
        throw notInScope("The target entity type is outside this sweep's filters");
      }
      continue;
    }
    if (key === "limit" || key === "ordering") continue;
    throw notInScope("The sweep filter cannot be verified for this target");
  }
}

/**
 * Confused-deputy guard (plan §11.1): a Tier 2 run may only read its own queue
 * item/case; a Tier 3 run is bounded by its sweep window. A queue id is never
 * authorized by an allowed case key: the queue set is checked on its own.
 * Throws `RiskToolError` before anything is returned.
 */
export function assertRunSubjectInScope(
  run: RiskAgentRunRecord,
  subject: {
    queueId?: string | null;
    caseKey?: string | null;
    caseQueueIds?: readonly string[];
    at?: Date | null;
    statuses?: readonly string[];
    entityKinds?: readonly string[];
  },
): void {
  if (run.tier === "tier3") {
    assertWithinSweepWindow(run, subject.at ?? null, { strict: false });
    if (subject.statuses || subject.entityKinds) {
      assertWithinSweepFilters(run, subject);
    }
    return;
  }

  const allowedQueueIds = scopedQueueIds(run);
  const allowedCaseKeys = scopedCaseKeys(run);
  const caseQueueIds = subject.caseQueueIds ?? [];
  const queueId = subject.queueId ?? null;
  const caseKey = subject.caseKey ?? null;

  if (queueId === null && caseKey === null) {
    throw notInScope("The requested subject is outside this run's scope");
  }
  if (queueId !== null && !allowedQueueIds.has(queueId)) {
    throw notInScope("The requested queue is outside this run's scope");
  }
  if (caseKey !== null) {
    const caseAllowed =
      allowedCaseKeys.has(caseKey) || caseQueueIds.some((id) => allowedQueueIds.has(id));
    if (!caseAllowed) {
      throw notInScope("The requested case is outside this run's scope");
    }
  }
}

function runOwnsTaskTarget(run: RiskAgentRunRecord, targetType: string, targetId: string): boolean {
  // `request_human` targets the run's own subject (or the run id when the run
  // has no subject); any other task id must be resolved to its owning run.
  return targetType === "task" && (targetId === run.subjectId || targetId === run.id);
}

/**
 * Same guard for proposed action targets. Tier 3 stays case-level and must
 * prove the target is inside both the sweep window and the normalized filters;
 * Tier 2 checks the exact queue set, the case set, and resolved owning
 * case/queue for `wallet_hold`/`task`. Every unchecked target type is denied.
 */
export function assertActionTargetInScope(
  run: RiskAgentRunRecord,
  targetType: string,
  targetId: string,
  resolved?: ResolvedRiskActionTarget | null,
): void {
  if (run.tier === "tier3") {
    if (!TIER3_CASE_LEVEL_TARGET_TYPES.includes(targetType)) {
      throw notInScope("Tier 3 may only propose case-level actions");
    }
    if (runOwnsTaskTarget(run, targetType, targetId)) return;
    if (!resolved) {
      throw notInScope("The target cannot be proven inside this sweep");
    }
    assertWithinSweepWindow(run, resolved.at, { strict: true });
    assertWithinSweepFilters(run, resolved);
    return;
  }

  const allowedQueueIds = scopedQueueIds(run);
  const allowedCaseKeys = scopedCaseKeys(run);

  switch (targetType) {
    case "queue":
      // A case key never authorizes a foreign queue id.
      if (!allowedQueueIds.has(targetId)) {
        throw notInScope("The target queue is outside this run's scope");
      }
      return;
    case "case":
      if (allowedCaseKeys.has(targetId)) return;
      if (resolved?.queueIds.some((id) => allowedQueueIds.has(id))) return;
      throw notInScope("The target case is outside this run's scope");
    case "wallet_hold":
    case "task": {
      if (runOwnsTaskTarget(run, targetType, targetId)) return;
      if (!resolved) {
        throw notInScope("The target cannot be proven inside this run's scope");
      }
      const queueMatch = resolved.queueIds.some((id) => allowedQueueIds.has(id));
      const caseMatch = resolved.caseKeys.some((key) => allowedCaseKeys.has(key));
      if (!queueMatch && !caseMatch) {
        throw notInScope("The target is outside this run's scope");
      }
      return;
    }
    default:
      throw notInScope("This target type is not permitted for the run");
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
    wallets: database.wallets,
    walletHolds: database.walletHolds,
    riskAgentActions: database.riskAgentActions,
    riskAgentRuns: database.riskAgentRuns,
    fraud: risk.createFraudService(),
    getPersistedCase: risk.getPersistedCase,
    listFraudCaseItems: risk.listFraudCaseItems,
    caseStoreUnavailable: risk.CaseStoreUnavailableError,
    hashEntityId: risk.hashEntityId,
    maskIdentifier: risk.maskIdentifier,
  };
}

type CaseRuntime = Awaited<ReturnType<typeof loadCaseRuntime>>;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function latestInstant(values: readonly (Date | null | undefined)[]): Date | null {
  let latest: Date | null = null;
  for (const value of values) {
    if (!value) continue;
    if (!latest || value.getTime() > latest.getTime()) latest = value;
  }
  return latest;
}

/**
 * Resolve one action target to the case/queue that owns it. A target that
 * cannot be proven (unknown hold, wallet without an owner, task without a
 * run) resolves to `null`, which the scope guard treats as a denial.
 */
export function createRiskActionTargetResolver(): RiskActionTargetResolver {
  return async (targetType, targetId) => {
    const runtime = await loadCaseRuntime();

    if (targetType === "case") {
      const record = await runtime.getPersistedCase(runtime.db, targetId);
      if (!record) return null;
      const items = await runtime.listFraudCaseItems(runtime.db, targetId);
      return {
        caseKeys: [record.caseKey],
        queueIds: items.map((item) => item.queueId),
        at: record.updatedAt,
        statuses: [record.status, ...items.map((item) => item.queueStatus)],
        entityKinds: [record.entityKind],
      };
    }

    if (targetType === "queue") {
      if (!UUID_PATTERN.test(targetId)) return null;
      const item = await runtime.fraud.getQueueItem(AGENT_ACTOR, targetId);
      const linked = await runtime.db
        .select({
          caseKey: runtime.fraudCases.caseKey,
          entityKind: runtime.fraudCases.entityKind,
          status: runtime.fraudCases.status,
          updatedAt: runtime.fraudCases.updatedAt,
        })
        .from(runtime.fraudCaseItems)
        .innerJoin(runtime.fraudCases, eq(runtime.fraudCaseItems.caseId, runtime.fraudCases.id))
        .where(eq(runtime.fraudCaseItems.queueId, targetId));
      return {
        caseKeys: linked.map((row) => row.caseKey),
        queueIds: [item.id],
        at: item.flaggedAt ?? latestInstant(linked.map((row) => row.updatedAt)),
        statuses: [item.status, ...linked.map((row) => row.status)],
        entityKinds: [...new Set(linked.map((row) => row.entityKind))],
      };
    }

    if (targetType === "wallet_hold") {
      if (!UUID_PATTERN.test(targetId)) return null;
      const [hold] = await runtime.db
        .select({
          walletId: runtime.walletHolds.walletId,
          status: runtime.walletHolds.status,
          createdAt: runtime.walletHolds.createdAt,
        })
        .from(runtime.walletHolds)
        .where(eq(runtime.walletHolds.id, targetId))
        .limit(1);
      if (!hold) return null;
      const [wallet] = await runtime.db
        .select({ ownerUserId: runtime.wallets.ownerUserId })
        .from(runtime.wallets)
        .where(eq(runtime.wallets.id, hold.walletId))
        .limit(1);
      if (!wallet?.ownerUserId) return null;
      const cases = await runtime.db
        .select({
          id: runtime.fraudCases.id,
          caseKey: runtime.fraudCases.caseKey,
          status: runtime.fraudCases.status,
          entityKind: runtime.fraudCases.entityKind,
          updatedAt: runtime.fraudCases.updatedAt,
        })
        .from(runtime.fraudCases)
        .where(
          and(
            eq(runtime.fraudCases.entityKind, "payer"),
            eq(runtime.fraudCases.entityHash, runtime.hashEntityId(wallet.ownerUserId)),
          ),
        );
      if (cases.length === 0) return null;
      const items = await runtime.db
        .select({ queueId: runtime.fraudCaseItems.queueId })
        .from(runtime.fraudCaseItems)
        .where(
          inArray(
            runtime.fraudCaseItems.caseId,
            cases.map((row) => row.id),
          ),
        );
      return {
        caseKeys: cases.map((row) => row.caseKey),
        queueIds: items.map((row) => row.queueId),
        at: latestInstant(cases.map((row) => row.updatedAt)) ?? hold.createdAt,
        statuses: [hold.status, ...cases.map((row) => row.status)],
        entityKinds: [...new Set(cases.map((row) => row.entityKind))],
      };
    }

    if (targetType === "task") {
      if (!UUID_PATTERN.test(targetId)) return null;
      const [action] = await runtime.db
        .select({ runId: runtime.riskAgentActions.runId })
        .from(runtime.riskAgentActions)
        .where(eq(runtime.riskAgentActions.id, targetId))
        .limit(1);
      if (!action?.runId) return null;
      const [run] = await runtime.db
        .select({
          subjectType: runtime.riskAgentRuns.subjectType,
          subjectId: runtime.riskAgentRuns.subjectId,
          scope: runtime.riskAgentRuns.scope,
          status: runtime.riskAgentRuns.status,
          updatedAt: runtime.riskAgentRuns.updatedAt,
        })
        .from(runtime.riskAgentRuns)
        .where(eq(runtime.riskAgentRuns.id, action.runId))
        .limit(1);
      if (!run) return null;
      const caseKeys = new Set<string>();
      const queueIds = new Set<string>();
      if (run.subjectType === "case" && run.subjectId) caseKeys.add(run.subjectId);
      if (run.subjectType === "queue" && run.subjectId) queueIds.add(run.subjectId);
      const scope = isRecord(run.scope) ? run.scope : {};
      const scopeQueue = scopeString(scope, "queueId");
      if (scopeQueue) queueIds.add(scopeQueue);
      const scopeCase = scopeString(scope, "caseKey");
      if (scopeCase) caseKeys.add(scopeCase);
      return {
        caseKeys: [...caseKeys],
        queueIds: [...queueIds],
        at: run.updatedAt,
        statuses: [run.status],
        entityKinds: [],
      };
    }

    return null;
  };
}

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
  const queueId = input.queueId ?? null;
  let caseKey = input.caseKey ?? null;

  // Scope first, where practical: a foreign queue/case key is rejected before
  // any database read. The post-load check below adds the linked queue ids and
  // the subject timestamp for the sweep window.
  assertRunSubjectInScope(run, { queueId, caseKey });

  const runtime = await loadCaseRuntime();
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
    statuses: [
      ...(queueItem ? [queueItem.status] : []),
      ...(caseRecord ? [caseRecord.status] : []),
    ],
    entityKinds: caseRecord ? [caseRecord.entityKind] : [],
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

/**
 * The entity-link lookback is bounded by the run: a Tier 3 sweep never looks
 * further back than its sweep window, and a Tier 2 run never looks further
 * than its own scope window (or the default single-case window). The input
 * schema cap still applies on top.
 */
export function clampEntityWindowDays(
  run: RiskAgentRunRecord,
  requested: number | undefined,
): number {
  const days = requested ?? DEFAULT_ENTITY_WINDOW_DAYS;
  const { start, end } = sweepWindow(run);
  if (start && end) {
    const spanDays = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / DAY_MS));
    return Math.min(days, spanDays);
  }
  return run.tier === "tier2" ? Math.min(days, DEFAULT_ENTITY_WINDOW_DAYS) : days;
}

async function readEntityLinks(
  run: RiskAgentRunRecord,
  input: RiskAgentToolInput["risk_get_entity_links"],
) {
  const runtime = await loadCaseRuntime();
  const windowDays = clampEntityWindowDays(run, input.windowDays);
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

async function readPolicy(store: RiskToolStore, input: RiskAgentToolInput["risk_get_policy"]) {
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

/**
 * Narrow ports: the gateway only records steps, proposes actions, completes
 * or fails a run and reads the kill switch. The full service/store satisfy
 * these, and a test double can implement exactly what is used.
 */
export type RiskToolService = Pick<
  RiskControlService,
  "recordStep" | "proposeAction" | "completeRun" | "failRun"
>;
export type RiskToolStore = Pick<RiskControlStore, "getState">;

export interface RiskToolActionDependencies {
  service: RiskToolService;
  store: RiskToolStore;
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

    async getEntityLinks(
      run: RiskAgentRunRecord,
      input: RiskAgentToolInput["risk_get_entity_links"],
    ) {
      return await readEntityLinks(run, input);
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
      const validation = validateRiskRunOutcome({
        tier: run.tier,
        outcomeSchemaVersion: input.outcomeSchemaVersion,
        outcome: input.outcome,
      });
      if (!validation.ok) {
        throw new RiskToolError("RISK_INVALID_INPUT", validation.message, 400);
      }
      const completed = await service.completeRun({
        runId: run.id,
        outcome: validation.outcome,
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
