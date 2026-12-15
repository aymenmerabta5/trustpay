// Persistence helpers for C1 fraud cases.
//
// The pure grouping/priority model is `case-model.ts`; this module maps it to
// `fraud_cases` / `fraud_case_items` (packages/database/src/schema/risk-cases.ts)
// and loads candidate alerts from the two tables that are already migrated:
// `analyst_queue` joined with `fraud_assessments`.
//
// The tables are declared in packages/database/src/schema/risk-cases.ts and
// exported from the schema barrel; this module still talks to them with
// parameterised SQL because the read model aggregates raw jsonb and uses
// Postgres-specific upserts. Every statement is a Drizzle `sql` template,
// never string concatenation. `fraudCaseTablesReady` lets a caller skip
// cleanly on a database where the migration has not landed.
//
// Entity identifiers are hashed with `hashEntityId` before they reach a case:
// the case tables store only stable hashes, never raw payer/device/merchant ids.

import { asc, eq, inArray, sql } from "drizzle-orm";
import { analystQueue, fraudAssessments, db as defaultDb } from "@repo/database";
import { hashEntityId } from "../fraud/velocity-windows";
import type { FraudDecisionValue } from "../fraud/policy";
import {
  rankFraudReasons,
  toPersistedTopReasons,
  type PersistedTopReason,
} from "../fraud-explain/reasons";
import {
  caseIdFor,
  groupAlertsIntoCases,
  topCaseDrivers,
  type CaseCandidate,
  type CaseEntityKind,
  type CaseGroup,
} from "./case-model";

type Database = typeof defaultDb;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Executor = Database | Transaction;
type SqlExecutor = Pick<Database, "execute">;

/** Queue statuses that are still being investigated. */
export const OPEN_QUEUE_STATUSES = ["pending", "in_review", "escalated"] as const;

/** Case table not migrated yet: callers can catch this and skip. */
export class CaseStoreUnavailableError extends Error {
  readonly code = "CASE_STORE_UNAVAILABLE";

  constructor() {
    super(
      "fraud_cases is not migrated yet; register risk-cases in the schema barrel and run db:generate/db:migrate",
    );
    this.name = "CaseStoreUnavailableError";
  }
}

/** Optimistic-concurrency / ownership conflict on a case mutation. */
export class CaseStoreConflictError extends Error {
  readonly code = "CASE_STORE_CONFLICT";

  constructor(message: string) {
    super(message);
    this.name = "CaseStoreConflictError";
  }
}

function rowsOf<T>(result: unknown): T[] {
  if (result && typeof result === "object" && Array.isArray((result as { rows?: unknown }).rows)) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

/** Whether `fraud_cases` exists in the connected database. */
export async function fraudCaseTablesReady(executor: SqlExecutor): Promise<boolean> {
  const result = await executor.execute(
    sql`select to_regclass('public.fraud_cases') is not null as ready`,
  );
  return Boolean(rowsOf<{ ready: boolean }>(result)[0]?.ready);
}

/** One analyst-queue row joined with its assessment evidence. */
export interface QueueCaseRow {
  queueId: string;
  txnId: string;
  status: string;
  flaggedAt: Date;
  score: number | null;
  expectedLossMinor: number | null;
  reasonCodes: readonly string[] | null;
  assignedAnalystId: string | null;
  claimedAt: Date | null;
  assessmentId: string | null;
  payerUserId: string | null;
  merchantId: string | null;
  deviceId: string | null;
  beneficiaryId: string | null;
  amountMinor: number | null;
  /** Assessment evidence used for the per-payment top-3 reasons. */
  features?: Record<string, number | string> | null;
  assessmentReasonCodes?:
    | readonly {
        code: string;
        label: string;
        detail: string;
        source: string;
      }[]
    | null;
  reviewThreshold?: number | null;
  blockThreshold?: number | null;
  modelDecision?: string | null;
  ruleDecision?: string | null;
}

/**
 * Map one queue+assessment row to a case candidate. Raw identifiers are
 * SHA-256 hashed; an absent identifier stays null so it cannot link alerts.
 */
export function caseCandidateFromQueueRow(
  row: QueueCaseRow,
  hash: (raw: string) => string = hashEntityId,
): CaseCandidate {
  const hashOf = (value: string | null): string | null =>
    value && value.trim() ? hash(value.trim()) : null;
  return {
    queueId: row.queueId,
    txnId: row.txnId,
    payerIdHash: hashOf(row.payerUserId),
    deviceIdHash: hashOf(row.deviceId),
    merchantIdHash: hashOf(row.merchantId),
    beneficiaryIdHash: hashOf(row.beneficiaryId),
    amountMinor: row.amountMinor ?? 0,
    score: row.score ?? 0,
    expectedLossMinor: row.expectedLossMinor ?? 0,
    flaggedAt: row.flaggedAt,
    status: row.status,
    reasonCodes: row.reasonCodes ?? [],
    assignedAnalystId: row.assignedAnalystId,
    claimedAt: row.claimedAt,
  };
}

/** Load open analyst-queue alerts with their assessment evidence. */
export async function loadQueueCaseRows(
  executor: Executor,
  options: { limit?: number; statuses?: readonly string[] } = {},
): Promise<QueueCaseRow[]> {
  const limit = Math.min(Math.max(options.limit ?? 500, 1), 5_000);
  const statuses = options.statuses ?? OPEN_QUEUE_STATUSES;
  const rows = await executor
    .select({
      queueId: analystQueue.id,
      txnId: analystQueue.txnId,
      status: analystQueue.status,
      flaggedAt: analystQueue.flaggedAt,
      score: analystQueue.score,
      expectedLossMinor: analystQueue.expectedLossMinor,
      reasonCodes: analystQueue.reasonCodes,
      assignedAnalystId: analystQueue.assignedAnalystId,
      claimedAt: analystQueue.assignedAt,
      assessmentId: analystQueue.assessmentId,
      payerUserId: fraudAssessments.actorUserId,
      merchantId: fraudAssessments.merchantId,
      deviceId: fraudAssessments.deviceId,
      beneficiaryId: fraudAssessments.beneficiaryId,
      amountMinor: fraudAssessments.amountMinor,
      features: fraudAssessments.features,
      assessmentReasonCodes: fraudAssessments.reasonCodes,
      reviewThreshold: fraudAssessments.reviewThreshold,
      blockThreshold: fraudAssessments.blockThreshold,
      modelDecision: fraudAssessments.modelDecision,
      ruleDecision: fraudAssessments.ruleDecision,
    })
    .from(analystQueue)
    .leftJoin(fraudAssessments, eq(analystQueue.assessmentId, fraudAssessments.id))
    .where(inArray(analystQueue.status, [...statuses]))
    .orderBy(asc(analystQueue.flaggedAt))
    .limit(limit);
  return rows.map((row) => ({
    ...row,
    reasonCodes: row.reasonCodes ?? [],
  }));
}

/** Group live queue alerts into cases (read-only materialisation). */
export async function buildCasesFromQueue(
  executor: Executor,
  options: {
    now?: Date;
    limit?: number;
    statuses?: readonly string[];
    slaHours?: number;
  } = {},
): Promise<{ groups: CaseGroup[]; candidates: CaseCandidate[] }> {
  const rows = await loadQueueCaseRows(executor, options);
  const candidates = rows.map((row) => caseCandidateFromQueueRow(row));
  const groups = groupAlertsIntoCases(candidates, {
    now: options.now ?? new Date(),
    ...(options.slaHours === undefined ? {} : { slaHours: options.slaHours }),
  });
  return { groups, candidates };
}

/**
 * Per-payment top-3 reasons for queue rows that carry their assessment
 * evidence. Rows without a feature vector (e.g. a queue entry whose assessment
 * was deleted) are omitted instead of inventing an explanation.
 */
export function buildTopReasonsByQueueId(
  rows: readonly QueueCaseRow[],
): Map<string, PersistedTopReason[]> {
  const result = new Map<string, PersistedTopReason[]>();
  for (const row of rows) {
    if (!row.features || !row.assessmentReasonCodes) continue;
    const score = row.score;
    const review = row.reviewThreshold;
    const block = row.blockThreshold;
    if (score === null || !Number.isFinite(score)) continue;
    if (review === null || review === undefined || !Number.isFinite(review)) continue;
    if (block === null || block === undefined || !Number.isFinite(block)) continue;
    const ranking = rankFraudReasons({
      features: row.features,
      reasonCodes: row.assessmentReasonCodes.map((reason) => ({
        code: reason.code,
        label: reason.label,
        detail: reason.detail,
        source: reason.source === "model" || reason.source === "rule" ? reason.source : "signal",
      })),
      score,
      thresholds: { review, block },
      modelDecision: (row.modelDecision as FraudDecisionValue) ?? "approve",
      ruleDecision: (row.ruleDecision as FraudDecisionValue) ?? "approve",
    });
    result.set(row.queueId, toPersistedTopReasons(ranking.topReasons));
  }
  return result;
}

/**
 * Full materialisation pipeline: queue + assessment rows -> entity-correlated
 * cases -> per-payment explanations -> upsert/link/close plan. Reads the
 * persisted case state only when the tables exist, so a preview works before
 * the migration.
 */
export async function buildCasePlanFromQueue(
  executor: Executor,
  options: {
    now?: Date;
    limit?: number;
    statuses?: readonly string[];
    slaHours?: number;
    closeMissing?: boolean;
  } = {},
): Promise<{
  groups: CaseGroup[];
  plan: CaseMaterializationPlan;
  topReasonsByQueueId: Map<string, PersistedTopReason[]>;
}> {
  const rows = await loadQueueCaseRows(executor, options);
  const now = options.now ?? new Date();
  const groups = groupAlertsIntoCases(
    rows.map((row) => caseCandidateFromQueueRow(row)),
    { now, ...(options.slaHours === undefined ? {} : { slaHours: options.slaHours }) },
  );
  const topReasonsByQueueId = buildTopReasonsByQueueId(rows);
  const existing = (await fraudCaseTablesReady(executor))
    ? await loadExistingCaseState(executor)
    : [];
  const plan = planCaseMaterialization(groups, existing, {
    topReasonsByQueueId,
    ...(options.closeMissing === undefined ? {} : { closeMissing: options.closeMissing }),
  });
  return { groups, plan, topReasonsByQueueId };
}

export interface ExistingCaseState {
  caseKey: string;
  status: string;
  itemQueueIds?: readonly string[];
}

export interface PlannedCaseUpsert {
  caseKey: string;
  entityKind: CaseEntityKind;
  entityHash: string;
  status: string;
  priority: number;
  expectedLossMinor: number;
  itemCount: number;
  oldestFlaggedAt: Date;
  slaDueAt: Date;
  assignedAnalystId: string | null;
  claimedAt: Date | null;
  topReasons: { code: string; label: string; source: string; contribution: number }[];
}

export interface PlannedCaseLink {
  caseKey: string;
  queueId: string;
  topReasons: { code: string; label: string; source: string; contribution: number }[];
}

export interface CaseMaterializationPlan {
  upserts: PlannedCaseUpsert[];
  links: PlannedCaseLink[];
  /** Existing cases that no longer have any alert and are not closed yet. */
  closeCaseKeys: string[];
}

/** Aggregate per-item reason snapshots into a case-level top-3. */
export function aggregateCaseReasons(
  items: readonly {
    queueId: string;
    reasonCodes?: readonly string[];
  }[],
  topReasonsByQueueId?: ReadonlyMap<
    string,
    readonly { code: string; label: string; source: string; contribution: number }[]
  >,
): { code: string; label: string; source: string; contribution: number }[] {
  if (!topReasonsByQueueId || topReasonsByQueueId.size === 0) {
    const codes = items
      .flatMap((item) => (item.reasonCodes ?? []).map((code) => code.trim()))
      .filter(Boolean)
      .sort();
    return topCaseDrivers(codes).map((code) => ({
      code,
      label: code,
      source: "rule",
      contribution: 0,
    }));
  }
  const merged = new Map<
    string,
    { code: string; label: string; source: string; contribution: number }
  >();
  for (const item of items) {
    for (const reason of topReasonsByQueueId.get(item.queueId) ?? []) {
      const existing = merged.get(reason.code);
      if (existing) existing.contribution += reason.contribution;
      else merged.set(reason.code, { ...reason });
    }
  }
  return [...merged.values()]
    .sort(
      (a, b) => b.contribution - a.contribution || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0),
    )
    .slice(0, 3);
}

/**
 * Diff the grouped cases against the persisted state: what to upsert, which
 * alerts to link (one case per alert), and which cases to close because every
 * alert left them. Pure and deterministic.
 */
export function planCaseMaterialization(
  groups: readonly CaseGroup[],
  existing: readonly ExistingCaseState[] = [],
  options: {
    topReasonsByQueueId?: ReadonlyMap<
      string,
      readonly { code: string; label: string; source: string; contribution: number }[]
    >;
    closeMissing?: boolean;
  } = {},
): CaseMaterializationPlan {
  const upserts: PlannedCaseUpsert[] = [];
  const links: PlannedCaseLink[] = [];
  const activeKeys = new Set<string>();

  for (const group of groups) {
    activeKeys.add(group.caseId);
    const reasons = aggregateCaseReasons(group.items, options.topReasonsByQueueId);
    upserts.push({
      caseKey: group.caseId,
      entityKind: group.entityKind,
      entityHash: group.primaryEntityHash,
      status: group.status,
      priority: group.priority,
      expectedLossMinor: group.expectedLossMinor,
      itemCount: group.itemCount,
      oldestFlaggedAt: group.oldestFlaggedAt,
      slaDueAt: group.slaDueAt,
      assignedAnalystId: group.assignedAnalystIds[0] ?? null,
      claimedAt: group.claimedAt,
      topReasons: reasons,
    });
    for (const item of group.items) {
      links.push({
        caseKey: group.caseId,
        queueId: item.queueId,
        topReasons: [...(options.topReasonsByQueueId?.get(item.queueId) ?? [])],
      });
    }
  }

  const closeCaseKeys =
    options.closeMissing === false
      ? []
      : existing
          // Only untouched cases are auto-closed: an analyst working a case
          // keeps it even when the queue window temporarily has no alert.
          .filter((entry) => entry.status === "open" && !activeKeys.has(entry.caseKey))
          .map((entry) => entry.caseKey)
          .sort();

  upserts.sort((a, b) => (a.caseKey < b.caseKey ? -1 : a.caseKey > b.caseKey ? 1 : 0));
  links.sort((a, b) =>
    a.queueId < b.queueId ? -1 : a.queueId > b.queueId ? 1 : a.caseKey < b.caseKey ? -1 : 1,
  );
  return { upserts, links, closeCaseKeys };
}

// ---------------------------------------------------------------------------
// SQL materialisation (fraud_cases / fraud_case_items)
// ---------------------------------------------------------------------------

export interface CaseMaterializationResult {
  casesUpserted: number;
  itemsLinked: number;
  casesClosed: number;
}

async function requireCaseTables(executor: SqlExecutor): Promise<void> {
  if (!(await fraudCaseTablesReady(executor))) throw new CaseStoreUnavailableError();
}

function jsonArray(value: readonly unknown[]): string {
  return JSON.stringify(value);
}

/**
 * Persist a plan. Existing investigation state is preserved: a case already
 * in_review/escalated/closed keeps its status, assignment and claim time, and
 * an alert link moves to the re-clustered case instead of duplicating.
 */
export async function materializeFraudCases(
  executor: Executor,
  groups: readonly CaseGroup[],
  options: {
    now?: Date;
    existing?: readonly ExistingCaseState[];
    topReasonsByQueueId?: ReadonlyMap<
      string,
      readonly { code: string; label: string; source: string; contribution: number }[]
    >;
    closeMissing?: boolean;
  } = {},
): Promise<CaseMaterializationResult> {
  await requireCaseTables(executor);
  const plan = planCaseMaterialization(groups, options.existing ?? [], options);
  return await applyCasePlan(executor, plan, options.now ?? new Date());
}

/**
 * Production entry point: read the live queue, group it into cases, explain
 * each payment and persist the diff in one call. Used by the case-
 * materialisation job; safe to run repeatedly (upserts + one link per alert).
 */
export async function materializeCasesFromQueue(
  executor: Executor,
  options: {
    now?: Date;
    limit?: number;
    statuses?: readonly string[];
    slaHours?: number;
    closeMissing?: boolean;
  } = {},
): Promise<CaseMaterializationResult> {
  await requireCaseTables(executor);
  const { plan } = await buildCasePlanFromQueue(executor, options);
  return await applyCasePlan(executor, plan, options.now ?? new Date());
}

/** Apply a materialisation plan with the investigation-state-preserving SQL. */
export async function applyCasePlan(
  executor: SqlExecutor,
  plan: CaseMaterializationPlan,
  now: Date = new Date(),
): Promise<CaseMaterializationResult> {
  if (plan.upserts.length > 0) {
    const values = sql.join(
      plan.upserts.map(
        (entry) =>
          sql`(${entry.caseKey}, ${entry.entityKind}, ${entry.entityHash}, ${entry.status}, ${entry.priority}, ${entry.expectedLossMinor}, ${entry.itemCount}, ${entry.oldestFlaggedAt}, ${entry.slaDueAt}, ${entry.assignedAnalystId}, ${entry.claimedAt}, ${jsonArray(entry.topReasons)}::jsonb)`,
      ),
      sql`, `,
    );
    await executor.execute(sql`
      insert into fraud_cases
        (case_key, entity_kind, entity_hash, status, priority, expected_loss_minor,
         item_count, oldest_flagged_at, sla_due_at, assigned_analyst_id, claimed_at,
         top_reasons)
      values ${values}
      -- case_key/entity columns repeat their names on purpose: the insert list
      -- also feeds the conflict update, where excluded.<col> is the new value.
      on conflict (case_key) do update set
        entity_kind = excluded.entity_kind,
        entity_hash = excluded.entity_hash,
        status = case
          when fraud_cases.status in ('in_review', 'escalated', 'closed') then fraud_cases.status
          else excluded.status
        end,
        priority = excluded.priority,
        expected_loss_minor = excluded.expected_loss_minor,
        item_count = excluded.item_count,
        oldest_flagged_at = excluded.oldest_flagged_at,
        sla_due_at = excluded.sla_due_at,
        assigned_analyst_id = coalesce(fraud_cases.assigned_analyst_id, excluded.assigned_analyst_id),
        claimed_at = coalesce(fraud_cases.claimed_at, excluded.claimed_at),
        top_reasons = excluded.top_reasons,
        updated_at = ${now}
    `);
  }

  if (plan.links.length > 0) {
    const values = sql.join(
      plan.links.map(
        (link) =>
          sql`(${link.caseKey}, ${link.queueId}::uuid, ${jsonArray(link.topReasons)}::jsonb)`,
      ),
      sql`, `,
    );
    await executor.execute(sql`
      insert into fraud_case_items (case_id, queue_id, top_reasons, added_at)
      select c.id, v.queue_id, v.top_reasons, ${now}
      from (values ${values}) as v(case_key, queue_id, top_reasons)
      join fraud_cases c on c.case_key = v.case_key
      on conflict (queue_id) do update set
        case_id = excluded.case_id,
        top_reasons = excluded.top_reasons
    `);
  }

  if (plan.closeCaseKeys.length > 0) {
    const keys = sql.join(
      plan.closeCaseKeys.map((key) => sql`${key}`),
      sql`, `,
    );
    await executor.execute(sql`
      update fraud_cases
      set status = 'closed', closed_at = ${now}, updated_at = ${now}
      where case_key in (${keys}) and status <> 'closed'
    `);
  }

  return {
    casesUpserted: plan.upserts.length,
    itemsLinked: plan.links.length,
    casesClosed: plan.closeCaseKeys.length,
  };
}

// ---------------------------------------------------------------------------
// Persisted case operations
// ---------------------------------------------------------------------------

export interface FraudCaseRecord {
  id: string;
  caseKey: string;
  entityKind: string;
  entityHash: string;
  status: string;
  priority: number;
  expectedLossMinor: number;
  itemCount: number;
  oldestFlaggedAt: Date | null;
  slaDueAt: Date | null;
  assignedAnalystId: string | null;
  claimedAt: Date | null;
  closedAt: Date | null;
  disposition: string | null;
  topReasons: { code: string; label: string; source: string; contribution: number }[];
  createdAt: Date;
  updatedAt: Date;
}

const CASE_COLUMNS = sql.raw(`
  id, case_key, entity_kind, entity_hash, status, priority, expected_loss_minor,
  item_count, oldest_flagged_at, sla_due_at, assigned_analyst_id, claimed_at,
  closed_at, disposition, top_reasons, created_at, updated_at
`);

interface FraudCaseRow {
  id: string;
  case_key: string;
  entity_kind: string;
  entity_hash: string;
  status: string;
  priority: number;
  expected_loss_minor: number;
  item_count: number;
  oldest_flagged_at: Date | string | null;
  sla_due_at: Date | string | null;
  assigned_analyst_id: string | null;
  claimed_at: Date | string | null;
  closed_at: Date | string | null;
  disposition: string | null;
  top_reasons: FraudCaseRecord["topReasons"] | null;
  created_at: Date | string;
  updated_at: Date | string;
}

/** Raw SQL columns bypass Drizzle's type mapping: normalise timestamps. */
function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function asOptionalDate(value: Date | string | null): Date | null {
  return value === null ? null : asDate(value);
}

/** Map the raw SQL row (snake_case) to the camelCase service record. */
function caseRecordFromRow(row: FraudCaseRow): FraudCaseRecord {
  return {
    id: row.id,
    caseKey: row.case_key,
    entityKind: row.entity_kind,
    entityHash: row.entity_hash,
    status: row.status,
    priority: row.priority,
    expectedLossMinor: row.expected_loss_minor,
    itemCount: row.item_count,
    oldestFlaggedAt: asOptionalDate(row.oldest_flagged_at),
    slaDueAt: asOptionalDate(row.sla_due_at),
    assignedAnalystId: row.assigned_analyst_id,
    claimedAt: asOptionalDate(row.claimed_at),
    closedAt: asOptionalDate(row.closed_at),
    disposition: row.disposition,
    topReasons: row.top_reasons ?? [],
    createdAt: asDate(row.created_at),
    updatedAt: asDate(row.updated_at),
  };
}

/** Read persisted cases, most urgent first. */
export async function listPersistedCases(
  executor: SqlExecutor,
  options: { status?: string; limit?: number } = {},
): Promise<FraudCaseRecord[]> {
  await requireCaseTables(executor);
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
  const where = options.status ? sql`where status = ${options.status}` : sql``;
  const result = await executor.execute(sql`
    select ${CASE_COLUMNS} from fraud_cases
    ${where}
    order by priority desc, expected_loss_minor desc, oldest_flagged_at asc, case_key asc
    limit ${limit}
  `);
  return rowsOf<FraudCaseRow>(result).map(caseRecordFromRow);
}

/** Read one persisted case by its deterministic key. */
export async function getPersistedCase(
  executor: SqlExecutor,
  caseKey: string,
): Promise<FraudCaseRecord | null> {
  await requireCaseTables(executor);
  const result = await executor.execute(sql`
    select ${CASE_COLUMNS} from fraud_cases where case_key = ${caseKey} limit 1
  `);
  const row = rowsOf<FraudCaseRow>(result)[0];
  return row ? caseRecordFromRow(row) : null;
}

export interface FraudCaseItemRecord {
  queueId: string;
  txnId: string;
  queueStatus: string;
  topReasons: { code: string; label: string; source: string; contribution: number }[];
  addedAt: Date;
}

/**
 * Payments linked to a case with their per-payment top-3 reasons. This is the
 * read the analyst UI renders: SHAP model contributions and rule codes for
 * each payment, not only the case aggregate.
 */
export async function listFraudCaseItems(
  executor: SqlExecutor,
  caseKey: string,
): Promise<FraudCaseItemRecord[]> {
  await requireCaseTables(executor);
  const result = await executor.execute(sql`
    select i.queue_id, q.txn_id, q.status as queue_status, i.top_reasons, i.added_at
    from fraud_case_items i
    join fraud_cases c on c.id = i.case_id
    join analyst_queue q on q.id = i.queue_id
    where c.case_key = ${caseKey}
    order by i.added_at asc, i.queue_id asc
  `);
  return rowsOf<{
    queue_id: string;
    txn_id: string;
    queue_status: string;
    top_reasons: FraudCaseItemRecord["topReasons"] | null;
    added_at: Date | string;
  }>(result).map((row) => ({
    queueId: row.queue_id,
    txnId: row.txn_id,
    queueStatus: row.queue_status,
    topReasons: row.top_reasons ?? [],
    addedAt: asDate(row.added_at),
  }));
}

/** Claim an open case for an analyst (idempotent for the current owner). */
export async function claimFraudCase(
  executor: SqlExecutor,
  input: { caseKey: string; analystId: string; now?: Date },
): Promise<FraudCaseRecord> {
  await requireCaseTables(executor);
  const now = input.now ?? new Date();
  const result = await executor.execute(sql`
    update fraud_cases
    set status = 'in_review',
        assigned_analyst_id = ${input.analystId},
        claimed_at = coalesce(claimed_at, ${now}),
        updated_at = ${now}
    where case_key = ${input.caseKey}
      and status <> 'closed'
      and (assigned_analyst_id is null or assigned_analyst_id = ${input.analystId})
    returning ${CASE_COLUMNS}
  `);
  const row = rowsOf<FraudCaseRow>(result)[0];
  if (!row) throw new CaseStoreConflictError("The case is closed or claimed by another analyst");
  return caseRecordFromRow(row);
}

/** Assign a case to an analyst (supervisor action). */
export async function assignFraudCase(
  executor: SqlExecutor,
  input: { caseKey: string; analystId: string; now?: Date },
): Promise<FraudCaseRecord> {
  await requireCaseTables(executor);
  const now = input.now ?? new Date();
  const result = await executor.execute(sql`
    update fraud_cases
    set assigned_analyst_id = ${input.analystId},
        claimed_at = coalesce(claimed_at, ${now}),
        updated_at = ${now}
    where case_key = ${input.caseKey} and status <> 'closed'
    returning ${CASE_COLUMNS}
  `);
  const row = rowsOf<FraudCaseRow>(result)[0];
  if (!row) throw new CaseStoreConflictError("The case does not exist or is closed");
  return caseRecordFromRow(row);
}

/** Close a case with a disposition. */
export async function closeFraudCase(
  executor: SqlExecutor,
  input: {
    caseKey: string;
    disposition: "confirmed_fraud" | "legitimate" | "escalated";
    now?: Date;
  },
): Promise<FraudCaseRecord> {
  await requireCaseTables(executor);
  const now = input.now ?? new Date();
  const result = await executor.execute(sql`
    update fraud_cases
    set status = 'closed',
        disposition = ${input.disposition},
        closed_at = ${now},
        updated_at = ${now}
    where case_key = ${input.caseKey} and status <> 'closed'
    returning ${CASE_COLUMNS}
  `);
  const row = rowsOf<FraudCaseRow>(result)[0];
  if (!row) throw new CaseStoreConflictError("The case does not exist or is already closed");
  return caseRecordFromRow(row);
}

/** Existing case keys + linked alerts, for the materialisation diff. */
export async function loadExistingCaseState(executor: SqlExecutor): Promise<ExistingCaseState[]> {
  await requireCaseTables(executor);
  const result = await executor.execute(sql`
    select c.case_key,
           c.status,
           coalesce(array_agg(i.queue_id::text) filter (where i.queue_id is not null), '{}') as item_queue_ids
    from fraud_cases c
    left join fraud_case_items i on i.case_id = c.id
    where c.status <> 'closed'
    group by c.case_key, c.status
  `);
  return rowsOf<{ case_key: string; status: string; item_queue_ids: string[] }>(result).map(
    (row) => ({
      caseKey: row.case_key,
      status: row.status,
      itemQueueIds: row.item_queue_ids,
    }),
  );
}

/** Re-export the deterministic case key helper for persistence callers. */
export { caseIdFor };
