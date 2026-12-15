// C1 fraud label store: materialise analyst outcomes into `fraud_label_store`.
//
// Pure planning rules (testable without a database):
//   - only `confirmed_fraud` (1) and `legitimate` (0) become targets;
//     `escalated`, `pending`, `reopened` and `expired` are censored (null) and
//     can never turn into a negative label;
//   - simulated dispositions are censored as well and are never
//     training-eligible (the database check constraint enforces the same
//     invariant independently of this module);
//   - a decided label matures after `DEFAULT_LABEL_MATURITY_DAYS` (7) by
//     default; eligibility is only granted once the window elapsed;
//   - a reopen retracts the current target, an override replaces it, and both
//     upsert the single row per queue item (history stays in analyst_decisions).
//
// The persistence half uses parameterised SQL for `fraud_label_store`
// (schema: packages/database/src/schema/risk-labels.ts); `fraudLabelStoreReady`
// lets jobs and tests skip cleanly on a database where the migration has not
// landed.
//
// Active-learning export ranks still-open alerts by uncertainty around the
// decision thresholds, and the retraining decision consumes the mature
// confirmation volume plus a drift-alert source (port) instead of a boolean
// handed in by hand.

import { desc, inArray, isNull, sql } from "drizzle-orm";
import { analystDecisions, analystQueue, db as defaultDb, fraudDriftAlerts } from "@repo/database";
import { parseInstant } from "../instant";
import {
  DEFAULT_LABEL_MATURITY_DAYS,
  isEligibleForTraining,
  labelToTarget,
  maturityWindowEnd,
  retrainingTrigger,
  type LabelDisposition,
  type LabelRecord,
  type LabelSource,
  type RetrainingDecision,
} from "./label-governance";
import {
  doubleReviewAgreement,
  sampleForSecondaryReview,
  type SampleOptions,
} from "./secondary-review";

type Database = typeof defaultDb;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Executor = Database | Transaction;
type SqlExecutor = Pick<Database, "execute">;

const LABEL_DISPOSITIONS: ReadonlySet<string> = new Set([
  "confirmed_fraud",
  "legitimate",
  "escalated",
  "pending",
  "reopened",
  "expired",
]);

const LABEL_SOURCES: ReadonlySet<string> = new Set(["analyst", "simulated", "imported_external"]);

/** `fraud_label_store` is not migrated yet: callers can catch this and skip. */
export class LabelStoreUnavailableError extends Error {
  readonly code = "LABEL_STORE_UNAVAILABLE";

  constructor() {
    super(
      "fraud_label_store is not migrated yet; register risk-labels in the schema barrel and run db:generate/db:migrate",
    );
    this.name = "LabelStoreUnavailableError";
  }
}

function rowsOf<T>(result: unknown): T[] {
  if (result && typeof result === "object" && Array.isArray((result as { rows?: unknown }).rows)) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

/** Whether `fraud_label_store` exists in the connected database. */
export async function fraudLabelStoreReady(executor: SqlExecutor): Promise<boolean> {
  const result = await executor.execute(
    sql`select to_regclass('public.fraud_label_store') is not null as ready`,
  );
  return Boolean(rowsOf<{ ready: boolean }>(result)[0]?.ready);
}

// ---------------------------------------------------------------------------
// Pure planning
// ---------------------------------------------------------------------------

/** Current state of one analyst-queue item, as far as labels are concerned. */
export interface QueueLabelSnapshot {
  queueId: string;
  assessmentId?: string | null;
  status: string;
  disposition: string | null;
  dispositionSource: string | null;
  analystId?: string | null;
  decidedAt: Date | string | null;
  finalLabel?: number | null;
  notes?: string | null;
  /**
   * True when the item was reopened after its last decision (the latest
   * `reopen` entry is newer than the latest disposition entry).
   */
  reopened?: boolean;
}

export interface LabelStorePlan {
  queueId: string;
  assessmentId: string | null;
  disposition: LabelDisposition;
  source: LabelSource;
  analystId: string | null;
  decidedAt: Date | null;
  maturityAt: Date | null;
  eligibleForTraining: boolean;
  target: 1 | 0 | null;
  notes: string | null;
}

export interface LabelPlanOptions {
  /** Maturity window in days (default 7). */
  maturityDays?: number;
  /** Reference time for eligibility (default now). */
  now?: Date | string;
}

/** Map a queue snapshot to the stored label disposition. */
export function labelDispositionFromQueue(snapshot: QueueLabelSnapshot): LabelDisposition {
  if (snapshot.reopened) return "reopened";
  if (snapshot.status === "expired") return "expired";
  const disposition = snapshot.disposition;
  if (disposition && LABEL_DISPOSITIONS.has(disposition)) {
    return disposition as LabelDisposition;
  }
  if (snapshot.status === "escalated") return "escalated";
  return "pending";
}

/** Map a queue snapshot to the label source (unknown sources are rejected). */
export function labelSourceFromQueue(snapshot: QueueLabelSnapshot): LabelSource {
  const source = snapshot.dispositionSource;
  if (source && LABEL_SOURCES.has(source)) return source as LabelSource;
  if (snapshot.analystId) return "analyst";
  // A decided row with no recorded source is external; an open row is just
  // unlabelled, and its censored target makes the source irrelevant.
  return snapshot.disposition ? "imported_external" : "analyst";
}

function optionalInstant(value: Date | string | null | undefined, field: string): Date | null {
  if (value === null || value === undefined) return null;
  try {
    return parseInstant(value);
  } catch {
    throw new RangeError(`${field} is not a valid date`);
  }
}

/**
 * Plan the upsert of one queue item's current label. Censored and simulated
 * outcomes always produce `target: null` and `eligibleForTraining: false`.
 */
export function planLabelStoreUpsert(
  snapshot: QueueLabelSnapshot,
  options: LabelPlanOptions = {},
): LabelStorePlan {
  const maturityDays = options.maturityDays ?? DEFAULT_LABEL_MATURITY_DAYS;
  const now = parseInstant(options.now ?? new Date());
  const disposition = labelDispositionFromQueue(snapshot);
  const source = labelSourceFromQueue(snapshot);
  const decidedAt = optionalInstant(snapshot.decidedAt, "decidedAt");
  const target = source === "simulated" ? null : labelToTarget(disposition);
  const maturityAt =
    source === "simulated" ? null : maturityWindowEnd(disposition, decidedAt, maturityDays);
  const record: LabelRecord = {
    id: snapshot.queueId,
    queueId: snapshot.queueId,
    disposition,
    source,
    decidedAt,
    analystId: snapshot.analystId ?? null,
  };
  const eligibility = isEligibleForTraining(record, { now, maturityDays });
  return {
    queueId: snapshot.queueId,
    assessmentId: snapshot.assessmentId ?? null,
    disposition,
    source,
    analystId: snapshot.analystId ?? null,
    decidedAt,
    maturityAt,
    eligibleForTraining: eligibility.eligible && target !== null,
    target,
    notes: snapshot.notes?.trim() ? snapshot.notes.trim() : null,
  };
}

// ---------------------------------------------------------------------------
// Persistence (fraud_label_store)
// ---------------------------------------------------------------------------

async function requireLabelStore(executor: SqlExecutor): Promise<void> {
  if (!(await fraudLabelStoreReady(executor))) throw new LabelStoreUnavailableError();
}

function labelValues(plan: LabelStorePlan) {
  return sql`(${plan.queueId}::uuid, ${plan.assessmentId}::uuid, ${plan.disposition}, ${plan.source}, ${plan.analystId}, ${plan.decidedAt}, ${plan.maturityAt}, ${plan.eligibleForTraining}, ${plan.target}, ${plan.notes})`;
}

function labelUpsertStatement(plans: readonly LabelStorePlan[]) {
  const values = sql.join(plans.map(labelValues), sql`, `);
  return sql`
    insert into fraud_label_store
      (queue_id, assessment_id, disposition, source, analyst_id, decided_at,
       maturity_at, eligible_for_training, target, notes)
    values ${values}
    on conflict (queue_id) do update set
      assessment_id = excluded.assessment_id,
      disposition = excluded.disposition,
      source = excluded.source,
      analyst_id = excluded.analyst_id,
      decided_at = excluded.decided_at,
      maturity_at = excluded.maturity_at,
      eligible_for_training = excluded.eligible_for_training,
      target = excluded.target,
      notes = coalesce(excluded.notes, fraud_label_store.notes),
      updated_at = now()
  `;
}

/** Upsert one planned label. */
export async function upsertFraudLabel(executor: SqlExecutor, plan: LabelStorePlan): Promise<void> {
  await requireLabelStore(executor);
  await executor.execute(labelUpsertStatement([plan]));
}

export interface LabelMaterializationResult {
  upserted: number;
  censored: number;
  simulated: number;
  eligible: number;
}

/**
 * Materialise recent queue items into the label store. Reopened items are
 * detected from the append-only decision log (latest reopen newer than the
 * latest disposition entry), so a reopen never leaves a stale target behind.
 */
export async function materializeFraudLabels(
  executor: Executor & SqlExecutor,
  options: { now?: Date; maturityDays?: number; limit?: number } = {},
): Promise<LabelMaterializationResult> {
  await requireLabelStore(executor);
  const limit = Math.min(Math.max(options.limit ?? 1_000, 1), 5_000);
  const rows = await executor
    .select({
      queueId: analystQueue.id,
      assessmentId: analystQueue.assessmentId,
      status: analystQueue.status,
      disposition: analystQueue.disposition,
      dispositionSource: analystQueue.dispositionSource,
      analystId: analystQueue.analystId,
      decidedAt: analystQueue.decidedAt,
      finalLabel: analystQueue.finalLabel,
      notes: analystQueue.notes,
    })
    .from(analystQueue)
    .orderBy(desc(analystQueue.updatedAt))
    .limit(limit);
  if (rows.length === 0) {
    return { upserted: 0, censored: 0, simulated: 0, eligible: 0 };
  }

  const ids = rows.map((row) => row.queueId);
  const decisionRows = await executor
    .select({
      queueId: analystDecisions.queueId,
      lastReopen: sql<Date | null>`max(${analystDecisions.occurredAt}) filter (where ${analystDecisions.action} = 'reopen')`,
      lastDecision: sql<Date | null>`max(${analystDecisions.occurredAt}) filter (where ${analystDecisions.action} in ('set_disposition', 'override', 'escalate'))`,
    })
    .from(analystDecisions)
    .where(inArray(analystDecisions.queueId, ids))
    .groupBy(analystDecisions.queueId);
  const reopenedIds = new Set<string>();
  for (const decision of decisionRows) {
    const reopen = decision.lastReopen ? new Date(decision.lastReopen).getTime() : null;
    const decided = decision.lastDecision ? new Date(decision.lastDecision).getTime() : null;
    if (reopen !== null && (decided === null || reopen > decided)) {
      reopenedIds.add(decision.queueId);
    }
  }

  const plans = rows.map((row) =>
    planLabelStoreUpsert(
      { ...row, reopened: reopenedIds.has(row.queueId) },
      { now: options.now, maturityDays: options.maturityDays },
    ),
  );
  await executor.execute(labelUpsertStatement(plans));

  return {
    upserted: plans.length,
    censored: plans.filter((plan) => plan.target === null).length,
    simulated: plans.filter((plan) => plan.source === "simulated").length,
    eligible: plans.filter((plan) => plan.eligibleForTraining).length,
  };
}

/**
 * Maturity-refresh job: promote decided labels whose maturity window elapsed.
 *
 * Materialisation stores `eligible_for_training = false` for a fresh decision;
 * this pass flips the flag once `maturity_at <= now`, and only for rows that
 * carry a real, non-simulated target. It never demotes a row - a reopen or
 * override is handled by the next materialisation upsert, which recomputes the
 * whole row.
 */
export async function refreshMaturedLabels(
  executor: SqlExecutor,
  options: { now?: Date; limit?: number } = {},
): Promise<{ matured: number }> {
  await requireLabelStore(executor);
  const now = options.now ?? new Date();
  const limit = Math.min(Math.max(options.limit ?? 5_000, 1), 20_000);
  const result = await executor.execute(sql`
    with matured as (
      select id from fraud_label_store
      where eligible_for_training = false
        and target is not null
        and source <> 'simulated'
        and maturity_at is not null
        and maturity_at <= ${now}
      order by maturity_at asc, id asc
      limit ${limit}
    )
    update fraud_label_store l
    set eligible_for_training = true, updated_at = ${now}
    from matured
    where l.id = matured.id
    returning l.id
  `);
  return { matured: rowsOf<{ id: string }>(result).length };
}

/** Reopen retracts the current label: censored, never negative. */
export async function reopenFraudLabel(
  executor: SqlExecutor,
  input: {
    queueId: string;
    assessmentId?: string | null;
    analystId?: string | null;
    notes?: string | null;
    now?: Date;
  },
): Promise<LabelStorePlan> {
  const plan = planLabelStoreUpsert(
    {
      queueId: input.queueId,
      assessmentId: input.assessmentId ?? null,
      status: "in_review",
      disposition: null,
      dispositionSource: input.analystId ? "analyst" : null,
      analystId: input.analystId ?? null,
      decidedAt: null,
      notes: input.notes ?? null,
      reopened: true,
    },
    { now: input.now },
  );
  await upsertFraudLabel(executor, plan);
  return plan;
}

/** Supervisor override replaces the current label with a fresh decision. */
export async function overrideFraudLabel(
  executor: SqlExecutor,
  input: {
    queueId: string;
    assessmentId?: string | null;
    disposition: "confirmed_fraud" | "legitimate" | "escalated";
    analystId: string;
    decidedAt?: Date;
    maturityDays?: number;
    notes?: string | null;
    now?: Date;
  },
): Promise<LabelStorePlan> {
  const plan = planLabelStoreUpsert(
    {
      queueId: input.queueId,
      assessmentId: input.assessmentId ?? null,
      status: input.disposition === "escalated" ? "escalated" : "decided",
      disposition: input.disposition,
      dispositionSource: "analyst",
      analystId: input.analystId,
      decidedAt: input.decidedAt ?? input.now ?? new Date(),
      notes: input.notes ?? null,
    },
    { now: input.now, maturityDays: input.maturityDays },
  );
  await upsertFraudLabel(executor, plan);
  return plan;
}

export interface StoredLabelRow {
  queueId: string;
  disposition: LabelDisposition;
  source: LabelSource;
  analystId: string | null;
  decidedAt: Date | null;
  maturityAt: Date | null;
  eligibleForTraining: boolean;
  target: number | null;
}

/** Persisted secondary-review record (fraud_label_reviews). */
export interface StoredLabelReview {
  id: string;
  labelId: string;
  queueId: string;
  reviewerId: string | null;
  round: number;
  firstDisposition: string;
  secondDisposition: string;
  agreed: boolean;
  reviewedAt: Date | null;
}

/** Record a second analyst's independent disposition for a label. */
export async function recordFraudLabelReview(
  executor: SqlExecutor,
  input: {
    labelId: string;
    queueId: string;
    reviewerId?: string | null;
    round?: number;
    firstDisposition: string;
    secondDisposition: string;
    reviewedAt?: Date;
    notes?: string | null;
  },
): Promise<StoredLabelReview> {
  const ready = await executor.execute(
    sql`select to_regclass('public.fraud_label_reviews') is not null as ready`,
  );
  if (!rowsOf<{ ready: boolean }>(ready)[0]?.ready) throw new LabelStoreUnavailableError();
  const agreed = doubleReviewAgreement(input.firstDisposition, input.secondDisposition).agreed;
  const result = await executor.execute(sql`
    insert into fraud_label_reviews
      (label_id, queue_id, reviewer_id, round, first_disposition, second_disposition,
       agreed, reviewed_at, notes)
    values
      (${input.labelId}::uuid, ${input.queueId}::uuid, ${input.reviewerId ?? null},
       ${input.round ?? 1}, ${input.firstDisposition}, ${input.secondDisposition},
       ${agreed}, ${input.reviewedAt ?? null}, ${input.notes ?? null})
    returning id, label_id, queue_id, reviewer_id, round, first_disposition,
              second_disposition, agreed, reviewed_at
  `);
  const [row] = rowsOf<{
    id: string;
    label_id: string;
    queue_id: string;
    reviewer_id: string | null;
    round: number;
    first_disposition: string;
    second_disposition: string;
    agreed: boolean;
    reviewed_at: Date | null;
  }>(result);
  if (!row) throw new Error("The secondary review was not stored");
  return {
    id: row.id,
    labelId: row.label_id,
    queueId: row.queue_id,
    reviewerId: row.reviewer_id,
    round: row.round,
    firstDisposition: row.first_disposition,
    secondDisposition: row.second_disposition,
    agreed: row.agreed,
    reviewedAt: row.reviewed_at,
  };
}

/** Read secondary-review records for the agreement metrics. */
export async function listFraudLabelReviews(
  executor: SqlExecutor,
  options: { limit?: number } = {},
): Promise<StoredLabelReview[]> {
  const ready = await executor.execute(
    sql`select to_regclass('public.fraud_label_reviews') is not null as ready`,
  );
  if (!rowsOf<{ ready: boolean }>(ready)[0]?.ready) throw new LabelStoreUnavailableError();
  const limit = Math.min(Math.max(options.limit ?? 500, 1), 5_000);
  const result = await executor.execute(sql`
    select id, label_id, queue_id, reviewer_id, round, first_disposition,
           second_disposition, agreed, reviewed_at
    from fraud_label_reviews
    order by coalesce(reviewed_at, created_at) desc
    limit ${limit}
  `);
  return rowsOf<{
    id: string;
    label_id: string;
    queue_id: string;
    reviewer_id: string | null;
    round: number;
    first_disposition: string;
    second_disposition: string;
    agreed: boolean;
    reviewed_at: Date | null;
  }>(result).map((row) => ({
    id: row.id,
    labelId: row.label_id,
    queueId: row.queue_id,
    reviewerId: row.reviewer_id,
    round: row.round,
    firstDisposition: row.first_disposition,
    secondDisposition: row.second_disposition,
    agreed: row.agreed,
    reviewedAt: row.reviewed_at,
  }));
}

/** One decided label that may be re-judged by a second analyst. */
export interface SecondaryReviewCandidate {
  labelId: string;
  queueId: string;
  disposition: string;
  source: string;
  decidedAt: Date;
  score: number | null;
  /** Next review round for this label (existing rounds + 1). */
  round: number;
}

/**
 * Scheduled secondary-review sample: mature, non-simulated labels that have
 * not been reviewed in their current round, sampled deterministically by the
 * hash-based selector in `secondary-review.ts`. Recording the actual second
 * disposition is a human action (`recordFraudLabelReview`).
 */
export async function planSecondaryReviewSample(
  executor: SqlExecutor,
  options: SampleOptions & { limit?: number } = {},
): Promise<SecondaryReviewCandidate[]> {
  await requireLabelStore(executor);
  const limit = Math.min(Math.max(options.limit ?? 1_000, 1), 5_000);
  const result = await executor.execute(sql`
    select l.id as label_id, l.queue_id, l.disposition, l.source, l.decided_at,
           q.score,
           coalesce(max(r.round), 0) + 1 as round
    from fraud_label_store l
    join analyst_queue q on q.id = l.queue_id
    left join fraud_label_reviews r on r.label_id = l.id
    where l.target is not null
      and l.source <> 'simulated'
      and l.decided_at is not null
    group by l.id, l.queue_id, l.disposition, l.source, l.decided_at, q.score
    order by l.decided_at desc
    limit ${limit}
  `);
  const candidates = rowsOf<{
    label_id: string;
    queue_id: string;
    disposition: string;
    source: string;
    decided_at: Date;
    score: number | null;
    round: number;
  }>(result).map((row) => ({
    labelId: row.label_id,
    queueId: row.queue_id,
    disposition: row.disposition,
    source: row.source,
    decidedAt: new Date(row.decided_at),
    score: row.score,
    round: Number(row.round),
  }));
  const sampled = sampleForSecondaryReview(candidates, options);
  const byQueue = new Map(candidates.map((candidate) => [candidate.queueId, candidate]));
  return sampled.map((item) => byQueue.get(item.queueId)!);
}

export async function listStoredLabels(
  executor: SqlExecutor,
  options: { limit?: number; eligibleOnly?: boolean } = {},
): Promise<StoredLabelRow[]> {
  await requireLabelStore(executor);
  const limit = Math.min(Math.max(options.limit ?? 500, 1), 5_000);
  const where = options.eligibleOnly ? sql`where eligible_for_training = true` : sql``;
  const result = await executor.execute(sql`
    select queue_id, disposition, source, analyst_id, decided_at, maturity_at,
           eligible_for_training, target
    from fraud_label_store
    ${where}
    order by coalesce(decided_at, created_at) desc
    limit ${limit}
  `);
  return rowsOf<{
    queue_id: string;
    disposition: LabelDisposition;
    source: LabelSource;
    analyst_id: string | null;
    decided_at: Date | null;
    maturity_at: Date | null;
    eligible_for_training: boolean;
    target: number | null;
  }>(result).map((row) => ({
    queueId: row.queue_id,
    disposition: row.disposition,
    source: row.source,
    analystId: row.analyst_id,
    decidedAt: row.decided_at,
    maturityAt: row.maturity_at,
    eligibleForTraining: row.eligible_for_training,
    target: row.target,
  }));
}

/**
 * Labels for a retraining decision, read from the persisted store (never from
 * request parameters). Simulated rows are excluded here as well as by the
 * pure eligibility check.
 */
export async function loadTrainingLabels(
  executor: SqlExecutor,
  options: { limit?: number } = {},
): Promise<LabelRecord[]> {
  await requireLabelStore(executor);
  const limit = Math.min(Math.max(options.limit ?? 5_000, 1), 20_000);
  const result = await executor.execute(sql`
    select queue_id, disposition, source, decided_at, analyst_id
    from fraud_label_store
    where source <> 'simulated'
    order by coalesce(decided_at, created_at) desc
    limit ${limit}
  `);
  return rowsOf<{
    queue_id: string;
    disposition: LabelDisposition;
    source: LabelSource;
    decided_at: Date | null;
    analyst_id: string | null;
  }>(result).map((row) => ({
    id: row.queue_id,
    queueId: row.queue_id,
    disposition: row.disposition,
    source: row.source,
    decidedAt: row.decided_at,
    analystId: row.analyst_id,
  }));
}

/**
 * Mature, non-simulated labels keyed by assessment id. Drift calibration and
 * champion/challenger statistics should read this instead of
 * `analyst_queue.final_label`: a simulated row is not ground truth and an
 * immature one can still flip (late chargeback/dispute).
 */
export async function loadMaturedLabelsByAssessment(
  executor: SqlExecutor,
  assessmentIds: readonly string[],
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (assessmentIds.length === 0) return result;
  await requireLabelStore(executor);
  const ids = sql.join(
    assessmentIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const rows = await executor.execute(sql`
    select assessment_id, target
    from fraud_label_store
    where assessment_id in (${ids})
      and eligible_for_training = true
      and source <> 'simulated'
      and target is not null
  `);
  for (const row of rowsOf<{ assessment_id: string; target: number }>(rows)) {
    result.set(row.assessment_id, row.target);
  }
  return result;
}

/** The stored label of one queue item, or null when it has not been materialised. */
export async function findStoredLabelByQueueId(
  executor: SqlExecutor,
  queueId: string,
): Promise<(StoredLabelRow & { id: string }) | null> {
  await requireLabelStore(executor);
  const result = await executor.execute(sql`
    select id, queue_id, disposition, source, analyst_id, decided_at, maturity_at,
           eligible_for_training, target
    from fraud_label_store
    where queue_id = ${queueId}::uuid
    limit 1
  `);
  const [row] = rowsOf<{
    id: string;
    queue_id: string;
    disposition: LabelDisposition;
    source: LabelSource;
    analyst_id: string | null;
    decided_at: Date | null;
    maturity_at: Date | null;
    eligible_for_training: boolean;
    target: number | null;
  }>(result);
  if (!row) return null;
  return {
    id: row.id,
    queueId: row.queue_id,
    disposition: row.disposition,
    source: row.source,
    analystId: row.analyst_id,
    decidedAt: row.decided_at,
    maturityAt: row.maturity_at,
    eligibleForTraining: row.eligible_for_training,
    target: row.target,
  };
}

// ---------------------------------------------------------------------------
// Active-learning export
// ---------------------------------------------------------------------------

export interface ActiveLearningCandidate {
  queueId: string;
  score: number;
  reviewThreshold: number;
  blockThreshold: number;
  decision: string;
  status: string;
  disposition?: string | null;
  expectedLossMinor?: number | null;
  reasonCodes?: readonly string[];
}

export interface ActiveLearningRow extends ActiveLearningCandidate {
  /** 1 at a threshold, falling exponentially with distance. */
  uncertainty: number;
  /** Model and analyst disagree (or the analyst escalated). */
  disagreement: boolean;
  /** Selection score: uncertainty plus a disagreement bonus. */
  priority: number;
}

export interface ActiveLearningQuery {
  limit?: number;
  /** Drop rows below this priority (default 0). */
  minPriority?: number;
  /** Statuses to consider (default pending, in_review, escalated). */
  statuses?: readonly string[];
}

/** Uncertainty scale in score units: one threshold away is ~e^-1 less important. */
export const ACTIVE_LEARNING_SCALE = 0.05;
export const ACTIVE_LEARNING_DISAGREEMENT_BONUS = 0.75;

function thresholdDistance(candidate: ActiveLearningCandidate): number {
  const { score, reviewThreshold, blockThreshold } = candidate;
  if (!Number.isFinite(score)) return Number.POSITIVE_INFINITY;
  const distances = [reviewThreshold, blockThreshold]
    .filter((threshold) => Number.isFinite(threshold))
    .map((threshold) => Math.abs(score - threshold));
  return distances.length > 0 ? Math.min(...distances) : Math.abs(score - 0.5);
}

/** Rank one candidate by how close it sits to a decision boundary. */
export function activeLearningPriority(candidate: ActiveLearningCandidate): {
  uncertainty: number;
  disagreement: boolean;
  priority: number;
} {
  const uncertainty = Math.exp(-thresholdDistance(candidate) / ACTIVE_LEARNING_SCALE);
  const disposition = candidate.disposition ?? null;
  const disagreement =
    disposition === "escalated" ||
    (disposition === "confirmed_fraud" && candidate.decision === "approve") ||
    (disposition === "legitimate" &&
      (candidate.decision === "block" || candidate.decision === "review"));
  return {
    uncertainty,
    disagreement,
    priority: uncertainty + (disagreement ? ACTIVE_LEARNING_DISAGREEMENT_BONUS : 0),
  };
}

/** Deterministic active-learning batch: highest priority first, queue id as tie-break. */
export function selectActiveLearningBatch(
  candidates: readonly ActiveLearningCandidate[],
  query: ActiveLearningQuery = {},
): ActiveLearningRow[] {
  const limit = Math.min(Math.max(query.limit ?? 50, 1), 500);
  const minPriority = query.minPriority ?? 0;
  const statuses = query.statuses ?? ["pending", "in_review", "escalated"];
  const allowed = new Set(statuses);
  return candidates
    .filter((candidate) => allowed.has(candidate.status))
    .map((candidate) => ({ ...candidate, ...activeLearningPriority(candidate) }))
    .filter((row) => row.priority >= minPriority)
    .sort(
      (a, b) =>
        b.priority - a.priority || (a.queueId < b.queueId ? -1 : a.queueId > b.queueId ? 1 : 0),
    )
    .slice(0, limit);
}

/**
 * DB-backed active-learning export: load the open queue (bounded), then rank
 * by uncertainty. Rows without a score or thresholds are skipped - they cannot
 * be positioned around a decision boundary.
 */
export async function exportActiveLearningBatch(
  executor: Executor,
  query: ActiveLearningQuery = {},
): Promise<ActiveLearningRow[]> {
  const statuses = query.statuses ?? ["pending", "in_review", "escalated"];
  const rows = await executor
    .select({
      queueId: analystQueue.id,
      score: analystQueue.score,
      reviewThreshold: analystQueue.thresholdReview,
      blockThreshold: analystQueue.thresholdBlock,
      decision: analystQueue.decision,
      status: analystQueue.status,
      disposition: analystQueue.disposition,
      expectedLossMinor: analystQueue.expectedLossMinor,
      reasonCodes: analystQueue.reasonCodes,
    })
    .from(analystQueue)
    .where(inArray(analystQueue.status, [...statuses]))
    .orderBy(desc(analystQueue.flaggedAt))
    .limit(5_000);
  const candidates: ActiveLearningCandidate[] = [];
  for (const row of rows) {
    if (row.score === null) continue;
    if (row.reviewThreshold === null || row.blockThreshold === null) continue;
    candidates.push({
      queueId: row.queueId,
      score: row.score,
      reviewThreshold: row.reviewThreshold,
      blockThreshold: row.blockThreshold,
      decision: row.decision,
      status: row.status,
      disposition: row.disposition,
      expectedLossMinor: row.expectedLossMinor,
      reasonCodes: row.reasonCodes ?? [],
    });
  }
  return selectActiveLearningBatch(candidates, query);
}

// ---------------------------------------------------------------------------
// Retraining trigger (confirmation volume + drift-alert interface)
// ---------------------------------------------------------------------------

export interface DriftAlert {
  code: string;
  severity: "watch" | "alert";
  detail?: string;
  capturedAt?: Date | string | null;
}

/** Port implemented by the drift-monitoring job. */
export interface DriftAlertSource {
  listActiveAlerts(now?: Date): Promise<readonly DriftAlert[]>;
}

/**
 * DriftAlertSource backed by the persisted `fraud_drift_alerts` rows (the
 * output of the drift snapshot job), so retraining no longer trusts a boolean
 * passed in by the caller. Acknowledged alerts are ignored.
 */
export function createDriftAlertSource(executor: Executor): DriftAlertSource {
  return {
    async listActiveAlerts(): Promise<readonly DriftAlert[]> {
      const rows = await executor
        .select({
          code: fraudDriftAlerts.metric,
          severity: fraudDriftAlerts.level,
          detail: fraudDriftAlerts.message,
          capturedAt: fraudDriftAlerts.dispatchedAt,
        })
        .from(fraudDriftAlerts)
        .where(isNull(fraudDriftAlerts.acknowledgedAt))
        .orderBy(desc(fraudDriftAlerts.dispatchedAt))
        .limit(200);
      return rows.map((row) => ({
        code: row.code,
        severity: row.severity === "alert" ? "alert" : "watch",
        detail: row.detail,
        capturedAt: row.capturedAt,
      }));
    },
  };
}

export interface RetrainingEvaluation extends RetrainingDecision {
  newConfirmations: number;
  driftAlert: boolean;
  watchAlertCodes: string[];
}

/**
 * Count confirmed-fraud labels that matured since `since` (all when null).
 * Simulated sources are excluded and the maturity window is applied, so a
 * fresh decision does not trigger a retrain on its own.
 */
export function countNewConfirmations(
  labels: readonly LabelRecord[],
  options: { since: Date | string | null; now: Date | string; maturityDays?: number },
): number {
  const since = options.since === null ? null : parseInstant(options.since);
  const maturityDays = options.maturityDays ?? DEFAULT_LABEL_MATURITY_DAYS;
  let count = 0;
  for (const label of labels) {
    if (label.disposition !== "confirmed_fraud" || label.source === "simulated") continue;
    const decidedAt = label.decidedAt ? parseInstant(label.decidedAt) : null;
    if (!decidedAt) continue;
    if (since !== null && decidedAt.getTime() < since.getTime()) continue;
    const eligibility = isEligibleForTraining(label, { now: options.now, maturityDays });
    if (eligibility.eligible) count += 1;
  }
  return count;
}

/** Retraining decision from mature confirmations plus the drift-alert interface. */
export function evaluateRetraining(input: {
  labels: readonly LabelRecord[];
  driftAlerts: readonly DriftAlert[];
  lastTrainedAt: Date | string | null;
  now: Date | string;
  minConfirmations?: number;
  maxAgeDays?: number;
  maturityDays?: number;
}): RetrainingEvaluation {
  const now = parseInstant(input.now);
  const newConfirmations = countNewConfirmations(input.labels, {
    since: input.lastTrainedAt,
    now,
    maturityDays: input.maturityDays,
  });
  const alerts = input.driftAlerts.filter(
    (alert) => alert.severity === "alert" || alert.severity === "watch",
  );
  const driftAlert = alerts.some((alert) => alert.severity === "alert");
  const decision = retrainingTrigger({
    driftAlert,
    newConfirmations,
    lastTrainedAt: input.lastTrainedAt,
    now,
    ...(input.minConfirmations === undefined ? {} : { minConfirmations: input.minConfirmations }),
    ...(input.maxAgeDays === undefined ? {} : { maxAgeDays: input.maxAgeDays }),
  });
  return {
    ...decision,
    newConfirmations,
    driftAlert,
    watchAlertCodes: alerts
      .filter((alert) => alert.severity === "watch")
      .map((alert) => alert.code)
      .sort(),
  };
}

/** Same decision, pulling alerts from a drift source instead of an array. */
export async function evaluateRetrainingWithSource(
  input: Omit<RetrainingEvaluationInput, "driftAlerts"> & { driftAlerts: DriftAlertSource },
): Promise<RetrainingEvaluation> {
  const now = parseInstant(input.now);
  const alerts = await input.driftAlerts.listActiveAlerts(now);
  return evaluateRetraining({ ...input, driftAlerts: alerts, now });
}

type RetrainingEvaluationInput = Parameters<typeof evaluateRetraining>[0];

export { DEFAULT_LABEL_MATURITY_DAYS, MS_PER_DAY } from "./label-governance";
