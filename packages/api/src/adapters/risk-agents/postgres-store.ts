// @allow-long 1100: one adapter owns the whole durable RiskControlStore ledger: kill-switch CAS, run/action idempotency, SKIP LOCKED outbox claims and the deterministic next-action projection
import "server-only";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import {
  analystQueue,
  riskAgentActions,
  riskAgentOutbox,
  riskAgentRuns,
  riskAgentSteps,
  riskControlEvents,
  riskControlState,
} from "@repo/database";
import {
  nextActionPriority,
  type RiskActionListFilter,
  type RiskActionStatus,
  type RiskAgentActionPatch,
  type RiskAgentActionRecord,
  type RiskAgentBudget,
  type RiskAgentOutboxRecord,
  type RiskAgentRunPatch,
  type RiskAgentRunRecord,
  type RiskAgentRunStatus,
  type RiskAgentStepRecord,
  type RiskAgentTier,
  type RiskAgentUsage,
  type RiskApprover,
  type RiskControlEventInput,
  type RiskControlEventRecord,
  type RiskControlState,
  type RiskControlStore,
  type RiskCreatedByType,
  type RiskEventActorType,
  type RiskEventSeverity,
  type RiskNextActionItem,
  type RiskOutboxStatus,
  type RiskOutboxTopic,
  type RiskProposerType,
  type RiskRunListFilter,
  type RiskRunSubjectType,
  type RiskRunTrigger,
  type RiskStepKind,
  type RiskStepStatus,
} from "@repo/services/risk/agents";

type Database = typeof import("@repo/database").db;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type RunRow = typeof riskAgentRuns.$inferSelect;
type StepRow = typeof riskAgentSteps.$inferSelect;
type ActionRow = typeof riskAgentActions.$inferSelect;
type OutboxRow = typeof riskAgentOutbox.$inferSelect;
type EventRow = typeof riskControlEvents.$inferSelect;
type StateRow = typeof riskControlState.$inferSelect;

const STATE_ID = "default";
const ACTIVE_RUN_STATUSES = [
  "queued",
  "dispatching",
  "running",
  "waiting_approval",
] as const satisfies readonly RiskAgentRunStatus[];
const OPEN_QUEUE_STATUSES = ["pending", "in_review", "escalated"] as const;
const OUTBOX_LEASE_MS = 5 * 60_000;
const FAILED_RUN_WINDOW_MS = 7 * 24 * 60 * 60_000;
const SLA_NEAR_MS = 2 * 60 * 60_000;

// --- Row -> port mapping -------------------------------------------------

function toControlState(row: StateRow): RiskControlState {
  return {
    agentsEnabled: row.agentsEnabled,
    tier2Enabled: row.tier2Enabled,
    tier3Enabled: row.tier3Enabled,
    actionsEnabled: row.actionsEnabled,
    autoDispatchEnabled: row.autoDispatchEnabled,
    maxConcurrentRuns: row.maxConcurrentRuns,
    maxRunsPerHour: row.maxRunsPerHour,
    dailyBudgetMinor: row.dailyBudgetMinor,
    spentTodayMinor: row.spentTodayMinor,
    version: row.version,
    updatedBy: row.updatedBy ?? "system",
    updatedAt: row.updatedAt,
    reason: row.reason,
  };
}

/**
 * The port budget is a superset of the column type (`maxToolCalls` has no
 * column). The extra key stays in jsonb so a round-trip never drops a limit.
 */
function toStoredBudget(budget: RiskAgentBudget): RunRow["budget"] {
  return { ...budget } as RunRow["budget"];
}

function fromStoredBudget(value: RunRow["budget"] | null | undefined): RiskAgentBudget {
  const stored = (value ?? {}) as RunRow["budget"] & { maxToolCalls?: number };
  return {
    maxSteps: stored.maxSteps ?? 0,
    maxToolCalls: stored.maxToolCalls ?? 0,
    maxTokens: stored.maxTokens ?? 0,
    maxWallClockMs: stored.maxWallClockMs ?? 0,
    maxCostMinor: stored.maxCostMinor ?? 0,
  };
}

/** Split token columns are summed; `toolCalls` rides along as an extra jsonb key. */
function toStoredUsage(usage: RiskAgentUsage): RunRow["usage"] {
  return {
    steps: usage.steps,
    tokensIn: usage.tokens,
    tokensOut: 0,
    costMinor: usage.costMinor,
    durationMs: usage.elapsedMs,
    toolCalls: usage.toolCalls,
  } as RunRow["usage"];
}

function fromStoredUsage(value: RunRow["usage"] | null | undefined): RiskAgentUsage {
  const stored = (value ?? {}) as RunRow["usage"] & { toolCalls?: number };
  return {
    steps: stored.steps ?? 0,
    toolCalls: stored.toolCalls ?? 0,
    tokens: (stored.tokensIn ?? 0) + (stored.tokensOut ?? 0),
    costMinor: stored.costMinor ?? 0,
    elapsedMs: stored.durationMs ?? 0,
  };
}

function toRun(row: RunRow): RiskAgentRunRecord {
  return {
    id: row.id,
    tier: row.tier as RiskAgentTier,
    trigger: row.trigger as RiskRunTrigger,
    address: row.address,
    harnessSessionId: row.harnessSessionId,
    status: row.status as RiskAgentRunStatus,
    subjectType: row.subjectType as RiskRunSubjectType | null,
    subjectId: row.subjectId,
    scope: row.scope,
    inputHash: row.inputHash,
    idempotencyKey: row.idempotencyKey,
    model: row.model,
    promptVersion: row.promptVersion,
    policyVersion: row.policyVersion,
    budget: fromStoredBudget(row.budget),
    usage: fromStoredUsage(row.usage),
    outcome: row.outcome,
    error: row.error,
    createdByType: row.createdByType as RiskCreatedByType,
    createdById: row.createdById,
    attempts: row.attempts,
    leaseUntil: row.leaseUntil,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    cancelledAt: row.cancelledAt,
    cancelledBy: row.cancelledBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toRunValues(run: RiskAgentRunRecord): typeof riskAgentRuns.$inferInsert {
  return {
    id: run.id,
    tier: run.tier,
    trigger: run.trigger,
    address: run.address,
    harnessSessionId: run.harnessSessionId,
    status: run.status,
    subjectType: run.subjectType,
    subjectId: run.subjectId,
    scope: run.scope,
    inputHash: run.inputHash,
    idempotencyKey: run.idempotencyKey,
    model: run.model,
    promptVersion: run.promptVersion,
    policyVersion: run.policyVersion,
    budget: toStoredBudget(run.budget),
    usage: toStoredUsage(run.usage),
    outcome: run.outcome,
    error: run.error,
    createdByType: run.createdByType,
    createdById: run.createdById,
    attempts: run.attempts,
    leaseUntil: run.leaseUntil,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    cancelledAt: run.cancelledAt,
    cancelledBy: run.cancelledBy,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
  };
}

function toRunPatch(patch: RiskAgentRunPatch): Partial<typeof riskAgentRuns.$inferInsert> {
  const values: Partial<typeof riskAgentRuns.$inferInsert> = {};
  if (patch.status !== undefined) values.status = patch.status;
  if (patch.harnessSessionId !== undefined) values.harnessSessionId = patch.harnessSessionId;
  if (patch.attempts !== undefined) values.attempts = patch.attempts;
  if (patch.leaseUntil !== undefined) values.leaseUntil = patch.leaseUntil;
  if (patch.startedAt !== undefined) values.startedAt = patch.startedAt;
  if (patch.completedAt !== undefined) values.completedAt = patch.completedAt;
  if (patch.cancelledAt !== undefined) values.cancelledAt = patch.cancelledAt;
  if (patch.cancelledBy !== undefined) values.cancelledBy = patch.cancelledBy;
  if (patch.usage !== undefined) values.usage = toStoredUsage(patch.usage);
  if (patch.outcome !== undefined) values.outcome = patch.outcome;
  if (patch.error !== undefined) values.error = patch.error;
  if (patch.updatedAt !== undefined) values.updatedAt = patch.updatedAt;
  return values;
}

function toStep(row: StepRow): RiskAgentStepRecord {
  return {
    id: row.id,
    runId: row.runId,
    seq: row.seq,
    callId: row.callId,
    kind: row.kind as RiskStepKind,
    name: row.name,
    input: row.input,
    output: row.output,
    status: row.status as RiskStepStatus,
    durationMs: row.durationMs,
    tokenIn: row.tokenIn,
    tokenOut: row.tokenOut,
    costMinor: row.costMinor,
    error: row.error,
    traceId: row.traceId,
    createdAt: row.createdAt,
  };
}

interface RunCreator {
  type: RiskCreatedByType;
  id: string;
}

function creatorOf(row: {
  creatorType: string | null;
  creatorId: string | null;
}): RunCreator | null {
  if (!row.creatorType || !row.creatorId) return null;
  return { type: row.creatorType as RiskCreatedByType, id: row.creatorId };
}

function readApprovals(result: Record<string, unknown> | null): RiskApprover[] {
  const value = result?.approvals;
  if (!Array.isArray(value)) return [];
  const approvals: RiskApprover[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const userId = typeof record.userId === "string" ? record.userId : null;
    const role = record.role;
    if (!userId) continue;
    if (role !== "analyst" && role !== "admin" && role !== "superAdmin") continue;
    approvals.push({ userId, role });
  }
  return approvals;
}

function normalizeProposerType(value: unknown): RiskProposerType | null {
  if (value === "agent" || value === "human") return value;
  // Older payloads used the actor vocabulary; a system proposer is the agent.
  if (value === "system") return "agent";
  return null;
}

function explicitProposer(
  source: Record<string, unknown> | null,
): { type: RiskProposerType; id: string | null } | null {
  if (!source) return null;
  const type = normalizeProposerType(source.proposerType);
  if (!type) return null;
  const id = typeof source.proposerId === "string" ? source.proposerId : null;
  return { type, id };
}

function toAction(row: ActionRow, creator: RunCreator | null): RiskAgentActionRecord {
  const proposer = (creator
    ? { type: creator.type === "user" ? ("human" as const) : ("agent" as const), id: creator.id }
    : null) ??
    explicitProposer(row.payload) ??
    explicitProposer(row.result) ?? { type: "agent" as const, id: "system:risk-agent" };
  return {
    id: row.id,
    runId: row.runId,
    stepId: row.stepId,
    actionType: row.actionType as RiskAgentActionRecord["actionType"],
    targetType: row.targetType as RiskAgentActionRecord["targetType"],
    targetId: row.targetId,
    payload: row.payload,
    payloadHash: row.payloadHash,
    riskLevel: row.riskLevel as RiskAgentActionRecord["riskLevel"],
    reversibility: row.reversibility as RiskAgentActionRecord["reversibility"],
    status: row.status as RiskActionStatus,
    approvalRequired: row.approvalRequired,
    approvals: readApprovals(row.result),
    approvedBy: row.approvedBy,
    approvedAt: row.approvedAt,
    deniedBy: row.deniedBy,
    deniedAt: row.deniedAt,
    approvalReason: row.approvalReason,
    executedAt: row.executedAt,
    executedBy: row.executedBy,
    revokedAt: row.revokedAt,
    revokedBy: row.revokedBy,
    revokeReason: row.revokeReason,
    compensationActionId: row.compensationActionId,
    result: row.result,
    error: row.error,
    idempotencyKey: row.idempotencyKey,
    expiresAt: row.expiresAt,
    proposerType: proposer.type,
    proposerId: proposer.id,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toActionValues(action: RiskAgentActionRecord): typeof riskAgentActions.$inferInsert {
  let result = action.result ? { ...action.result } : null;
  if (action.approvals.length > 0) {
    result = { ...result, approvals: [...action.approvals] };
  }
  // A run-less action has no run creator to derive from: persist the proposer
  // beside the approvals. The payload is never touched (it is hash-bound).
  if (!action.runId) {
    result = { ...result, proposerType: action.proposerType, proposerId: action.proposerId };
  }
  return {
    id: action.id,
    runId: action.runId,
    stepId: action.stepId,
    actionType: action.actionType,
    targetType: action.targetType,
    targetId: action.targetId,
    payload: action.payload,
    payloadHash: action.payloadHash,
    riskLevel: action.riskLevel,
    reversibility: action.reversibility,
    status: action.status,
    approvalRequired: action.approvalRequired,
    approvedBy: action.approvedBy,
    approvedAt: action.approvedAt,
    deniedBy: action.deniedBy,
    deniedAt: action.deniedAt,
    approvalReason: action.approvalReason,
    executedAt: action.executedAt,
    executedBy: action.executedBy,
    revokedAt: action.revokedAt,
    revokedBy: action.revokedBy,
    revokeReason: action.revokeReason,
    compensationActionId: action.compensationActionId,
    result,
    error: action.error,
    idempotencyKey: action.idempotencyKey,
    expiresAt: action.expiresAt,
    createdAt: action.createdAt,
    updatedAt: action.updatedAt,
  };
}

type ActionUpdate = Partial<Omit<typeof riskAgentActions.$inferInsert, "result">> & {
  result?: Record<string, unknown> | null | SQL;
};

function toActionPatch(patch: RiskAgentActionPatch): ActionUpdate {
  const values: ActionUpdate = {};
  if (patch.status !== undefined) values.status = patch.status;
  if (patch.approvedBy !== undefined) values.approvedBy = patch.approvedBy;
  if (patch.approvedAt !== undefined) values.approvedAt = patch.approvedAt;
  if (patch.deniedBy !== undefined) values.deniedBy = patch.deniedBy;
  if (patch.deniedAt !== undefined) values.deniedAt = patch.deniedAt;
  if (patch.approvalReason !== undefined) values.approvalReason = patch.approvalReason;
  if (patch.executedAt !== undefined) values.executedAt = patch.executedAt;
  if (patch.executedBy !== undefined) values.executedBy = patch.executedBy;
  if (patch.revokedAt !== undefined) values.revokedAt = patch.revokedAt;
  if (patch.revokedBy !== undefined) values.revokedBy = patch.revokedBy;
  if (patch.revokeReason !== undefined) values.revokeReason = patch.revokeReason;
  if (patch.compensationActionId !== undefined) {
    values.compensationActionId = patch.compensationActionId;
  }
  if (patch.error !== undefined) values.error = patch.error;
  if (patch.updatedAt !== undefined) values.updatedAt = patch.updatedAt;
  if (patch.result !== undefined) {
    values.result =
      patch.approvals !== undefined
        ? { ...patch.result, approvals: patch.approvals }
        : patch.result;
  } else if (patch.approvals !== undefined) {
    // Merge the collected eyes without replacing the rest of the metadata.
    values.result = sql`jsonb_set(coalesce(${riskAgentActions.result}, '{}'::jsonb), '{approvals}', ${JSON.stringify(patch.approvals)}::jsonb, true)`;
  }
  return values;
}

function toOutbox(row: OutboxRow): RiskAgentOutboxRecord {
  return {
    id: row.id,
    topic: row.topic as RiskOutboxTopic,
    aggregateType: row.aggregateType,
    aggregateId: row.aggregateId,
    payload: row.payload,
    idempotencyKey: row.idempotencyKey,
    status: row.status as RiskOutboxStatus,
    availableAt: row.availableAt,
    attempts: row.attempts,
    lastError: row.lastError,
    createdAt: row.createdAt,
    processedAt: row.processedAt,
  };
}

function toOutboxValues(row: RiskAgentOutboxRecord): typeof riskAgentOutbox.$inferInsert {
  return {
    id: row.id,
    topic: row.topic,
    aggregateType: row.aggregateType,
    aggregateId: row.aggregateId,
    payload: row.payload,
    idempotencyKey: row.idempotencyKey,
    status: row.status,
    availableAt: row.availableAt,
    attempts: row.attempts,
    lastError: row.lastError,
    createdAt: row.createdAt,
    processedAt: row.processedAt,
  };
}

function toEvent(row: EventRow): RiskControlEventRecord {
  return {
    seq: row.seq,
    id: row.id,
    eventType: row.eventType,
    severity: row.severity as RiskEventSeverity,
    actorType: row.actorType as RiskEventActorType,
    actorId: row.actorId,
    runId: row.runId,
    actionId: row.actionId,
    queueId: row.queueId,
    caseId: row.caseId,
    title: row.title,
    summary: row.summary,
    payload: row.payload,
    href: row.href,
    createdAt: row.createdAt,
  };
}

function toEventValues(
  event: RiskControlEventInput & { id: string; createdAt: Date },
): typeof riskControlEvents.$inferInsert {
  return {
    id: event.id,
    eventType: event.eventType,
    severity: event.severity,
    actorType: event.actorType,
    actorId: event.actorId,
    runId: event.runId ?? null,
    actionId: event.actionId ?? null,
    queueId: event.queueId ?? null,
    caseId: event.caseId ?? null,
    title: event.title,
    summary: event.summary,
    payload: event.payload ?? {},
    href: event.href ?? null,
    createdAt: event.createdAt,
  };
}

// --- Store ---------------------------------------------------------------

/**
 * Durable Postgres implementation of the risk control plane ledger
 * (plan §5/§6). Every conditional transition is a single guarded statement or
 * runs in a transaction; the outbox claim uses `FOR UPDATE SKIP LOCKED`.
 */
export function createRiskControlPostgresStore(dependencies: { db: Database }): RiskControlStore {
  const database = dependencies.db;

  async function runCreator(tx: Transaction, runId: string | null): Promise<RunCreator | null> {
    if (!runId) return null;
    const rows = await tx
      .select({
        createdByType: riskAgentRuns.createdByType,
        createdById: riskAgentRuns.createdById,
      })
      .from(riskAgentRuns)
      .where(eq(riskAgentRuns.id, runId))
      .limit(1);
    const row = rows[0];
    return row ? { type: row.createdByType as RiskCreatedByType, id: row.createdById } : null;
  }

  return {
    async getState(): Promise<RiskControlState> {
      return await database.transaction(async (tx) => {
        const existing = await tx
          .select()
          .from(riskControlState)
          .where(eq(riskControlState.id, STATE_ID))
          .limit(1);
        if (existing[0]) return toControlState(existing[0]);
        await tx
          .insert(riskControlState)
          .values({
            id: STATE_ID,
            agentsEnabled: false,
            tier2Enabled: false,
            tier3Enabled: false,
            actionsEnabled: false,
            autoDispatchEnabled: false,
            maxConcurrentRuns: 4,
            maxRunsPerHour: 60,
            dailyBudgetMinor: 5000,
            spentTodayMinor: 0,
            updatedBy: "system:risk-agent",
            updatedAt: new Date(),
            reason: "initial",
            version: 1,
          })
          .onConflictDoNothing();
        const created = await tx
          .select()
          .from(riskControlState)
          .where(eq(riskControlState.id, STATE_ID))
          .limit(1);
        if (!created[0]) throw new Error("Risk control state initialization did not resolve");
        return toControlState(created[0]);
      });
    },

    async updateState(input) {
      type StateUpdate = Partial<Omit<typeof riskControlState.$inferInsert, "version">> & {
        version: number | SQL;
      };
      const values: StateUpdate = {
        updatedBy: input.updatedBy,
        updatedAt: input.updatedAt,
        reason: input.reason,
        version: sql`${riskControlState.version} + 1`,
      };
      const patch = input.patch;
      if (patch.agentsEnabled !== undefined) values.agentsEnabled = patch.agentsEnabled;
      if (patch.tier2Enabled !== undefined) values.tier2Enabled = patch.tier2Enabled;
      if (patch.tier3Enabled !== undefined) values.tier3Enabled = patch.tier3Enabled;
      if (patch.actionsEnabled !== undefined) values.actionsEnabled = patch.actionsEnabled;
      if (patch.autoDispatchEnabled !== undefined) {
        values.autoDispatchEnabled = patch.autoDispatchEnabled;
      }
      if (patch.maxConcurrentRuns !== undefined) values.maxConcurrentRuns = patch.maxConcurrentRuns;
      if (patch.maxRunsPerHour !== undefined) values.maxRunsPerHour = patch.maxRunsPerHour;
      if (patch.dailyBudgetMinor !== undefined) values.dailyBudgetMinor = patch.dailyBudgetMinor;
      if (patch.spentTodayMinor !== undefined) values.spentTodayMinor = patch.spentTodayMinor;

      return await database.transaction(async (tx) => {
        const rows = await tx
          .update(riskControlState)
          .set(values)
          .where(
            and(
              eq(riskControlState.id, STATE_ID),
              eq(riskControlState.version, input.expectedVersion),
            ),
          )
          .returning();
        return rows[0] ? toControlState(rows[0]) : null;
      });
    },

    async appendEvent(event) {
      const rows = await database
        .insert(riskControlEvents)
        .values(toEventValues(event))
        .onConflictDoNothing({ target: riskControlEvents.id })
        .returning();
      if (rows[0]) return toEvent(rows[0]);
      // At-least-once delivery replays the same event id; return the stored row.
      const replay = await database
        .select()
        .from(riskControlEvents)
        .where(eq(riskControlEvents.id, event.id))
        .limit(1);
      if (!replay[0]) throw new Error("Risk control event insert conflicted without a stored row");
      return toEvent(replay[0]);
    },

    async listEvents(after, limit) {
      const rows = await database
        .select()
        .from(riskControlEvents)
        .where(gt(riskControlEvents.seq, after))
        .orderBy(asc(riskControlEvents.seq))
        .limit(limit);
      return rows.map(toEvent);
    },

    async createRun(run) {
      return await database.transaction(async (tx) => {
        const inserted = await tx
          .insert(riskAgentRuns)
          .values(toRunValues(run))
          .onConflictDoNothing()
          .returning();
        if (inserted[0]) return { run: toRun(inserted[0]), created: true };
        const replay = await tx
          .select()
          .from(riskAgentRuns)
          .where(eq(riskAgentRuns.idempotencyKey, run.idempotencyKey))
          .limit(1)
          .for("update");
        if (replay[0]) return { run: toRun(replay[0]), created: false };
        // The active-address/session partial indexes can also reject the insert;
        // the caller wanted the active run anyway.
        const active = await tx
          .select()
          .from(riskAgentRuns)
          .where(
            and(
              eq(riskAgentRuns.address, run.address),
              inArray(riskAgentRuns.status, [...ACTIVE_RUN_STATUSES]),
            ),
          )
          .limit(1)
          .for("update");
        if (active[0]) return { run: toRun(active[0]), created: false };
        throw new Error("Risk run insert conflicted without a resolvable row");
      });
    },

    async getRun(runId) {
      const rows = await database
        .select()
        .from(riskAgentRuns)
        .where(eq(riskAgentRuns.id, runId))
        .limit(1);
      return rows[0] ? toRun(rows[0]) : null;
    },

    async findActiveRunByAddress(address) {
      const rows = await database
        .select()
        .from(riskAgentRuns)
        .where(
          and(
            eq(riskAgentRuns.address, address),
            inArray(riskAgentRuns.status, [...ACTIVE_RUN_STATUSES]),
          ),
        )
        .orderBy(desc(riskAgentRuns.createdAt))
        .limit(1);
      return rows[0] ? toRun(rows[0]) : null;
    },

    async findActiveRunBySessionId(sessionId) {
      const rows = await database
        .select()
        .from(riskAgentRuns)
        .where(
          and(
            eq(riskAgentRuns.harnessSessionId, sessionId),
            inArray(riskAgentRuns.status, [...ACTIVE_RUN_STATUSES]),
          ),
        )
        .orderBy(desc(riskAgentRuns.createdAt))
        .limit(1);
      return rows[0] ? toRun(rows[0]) : null;
    },

    async listRuns(filter: RiskRunListFilter) {
      const conditions = [];
      if (filter.tier !== undefined) conditions.push(eq(riskAgentRuns.tier, filter.tier));
      if (filter.statuses !== undefined) {
        if (filter.statuses.length === 0) return [];
        conditions.push(inArray(riskAgentRuns.status, [...filter.statuses]));
      }
      if (filter.subjectType !== undefined) {
        conditions.push(eq(riskAgentRuns.subjectType, filter.subjectType));
      }
      if (filter.subjectId !== undefined) {
        conditions.push(eq(riskAgentRuns.subjectId, filter.subjectId));
      }
      const rows = await database
        .select()
        .from(riskAgentRuns)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(riskAgentRuns.createdAt), desc(riskAgentRuns.id))
        .limit(filter.limit);
      return rows.map(toRun);
    },

    async updateRun(input) {
      const values = toRunPatch(input.patch);
      const conditions = [eq(riskAgentRuns.id, input.id)];
      if (input.expectedStatus !== undefined) {
        conditions.push(eq(riskAgentRuns.status, input.expectedStatus));
      }
      if (Object.keys(values).length === 0) {
        const current = await database
          .select()
          .from(riskAgentRuns)
          .where(and(...conditions))
          .limit(1);
        return current[0] ? toRun(current[0]) : null;
      }
      const rows = await database
        .update(riskAgentRuns)
        .set(values)
        .where(and(...conditions))
        .returning();
      return rows[0] ? toRun(rows[0]) : null;
    },

    async appendStep(step) {
      const inserted = await database
        .insert(riskAgentSteps)
        .values({
          id: step.id,
          runId: step.runId,
          seq: step.seq,
          callId: step.callId,
          kind: step.kind,
          name: step.name,
          input: step.input,
          output: step.output,
          status: step.status,
          durationMs: step.durationMs,
          tokenIn: step.tokenIn,
          tokenOut: step.tokenOut,
          costMinor: step.costMinor,
          error: step.error,
          traceId: step.traceId,
          createdAt: step.createdAt,
        })
        .onConflictDoNothing()
        .returning();
      if (inserted[0]) return toStep(inserted[0]);
      // A replayed tool call or step number returns the already recorded step.
      const replay = await database
        .select()
        .from(riskAgentSteps)
        .where(
          and(
            eq(riskAgentSteps.runId, step.runId),
            // Either unique key may have conflicted: the step number or the
            // replayed tool call id.
            or(
              eq(riskAgentSteps.seq, step.seq),
              step.callId !== null ? eq(riskAgentSteps.callId, step.callId) : undefined,
            ),
          ),
        )
        .orderBy(asc(riskAgentSteps.seq))
        .limit(1);
      if (!replay[0]) throw new Error("Risk step insert conflicted without a resolvable row");
      return toStep(replay[0]);
    },

    async listSteps(runId) {
      const rows = await database
        .select()
        .from(riskAgentSteps)
        .where(eq(riskAgentSteps.runId, runId))
        .orderBy(asc(riskAgentSteps.seq));
      return rows.map(toStep);
    },

    async createAction(action) {
      return await database.transaction(async (tx) => {
        const inserted = await tx
          .insert(riskAgentActions)
          .values(toActionValues(action))
          .onConflictDoNothing()
          .returning();
        if (inserted[0]) {
          return {
            action: toAction(inserted[0], await runCreator(tx, inserted[0].runId)),
            created: true,
          };
        }
        const replay = await tx
          .select()
          .from(riskAgentActions)
          .where(eq(riskAgentActions.idempotencyKey, action.idempotencyKey))
          .limit(1)
          .for("update");
        const row =
          replay[0] ??
          (
            await tx
              .select()
              .from(riskAgentActions)
              .where(eq(riskAgentActions.id, action.id))
              .limit(1)
              .for("update")
          )[0];
        if (!row) throw new Error("Risk action insert conflicted without a resolvable row");
        return { action: toAction(row, await runCreator(tx, row.runId)), created: false };
      });
    },

    async getAction(actionId) {
      const rows = await database
        .select({
          action: riskAgentActions,
          creatorType: riskAgentRuns.createdByType,
          creatorId: riskAgentRuns.createdById,
        })
        .from(riskAgentActions)
        .leftJoin(riskAgentRuns, eq(riskAgentActions.runId, riskAgentRuns.id))
        .where(eq(riskAgentActions.id, actionId))
        .limit(1);
      const row = rows[0];
      return row ? toAction(row.action, creatorOf(row)) : null;
    },

    async updateAction(input) {
      if (input.expectedStatuses.length === 0) return null;
      const values = toActionPatch(input.patch);
      return await database.transaction(async (tx) => {
        const rows = await tx
          .update(riskAgentActions)
          .set(values)
          .where(
            and(
              eq(riskAgentActions.id, input.id),
              inArray(riskAgentActions.status, [...input.expectedStatuses]),
            ),
          )
          .returning();
        const row = rows[0];
        if (!row) return null;
        return toAction(row, await runCreator(tx, row.runId));
      });
    },

    async listActions(filter: RiskActionListFilter) {
      const conditions = [];
      if (filter.statuses !== undefined) {
        if (filter.statuses.length === 0) return [];
        conditions.push(inArray(riskAgentActions.status, [...filter.statuses]));
      }
      if (filter.runId !== undefined) conditions.push(eq(riskAgentActions.runId, filter.runId));
      if (filter.targetType !== undefined) {
        conditions.push(eq(riskAgentActions.targetType, filter.targetType));
      }
      if (filter.targetId !== undefined) {
        conditions.push(eq(riskAgentActions.targetId, filter.targetId));
      }
      const rows = await database
        .select({
          action: riskAgentActions,
          creatorType: riskAgentRuns.createdByType,
          creatorId: riskAgentRuns.createdById,
        })
        .from(riskAgentActions)
        .leftJoin(riskAgentRuns, eq(riskAgentActions.runId, riskAgentRuns.id))
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(riskAgentActions.createdAt), desc(riskAgentActions.id))
        .limit(filter.limit);
      return rows.map((row) => toAction(row.action, creatorOf(row)));
    },

    async listApprovals(input) {
      // `now` is not a filter: the executor must still see approved actions
      // that expired so it can mark them expired.
      const conditions = [];
      if (input.statuses !== undefined) {
        if (input.statuses.length === 0) return [];
        conditions.push(inArray(riskAgentActions.status, [...input.statuses]));
      }
      const rows = await database
        .select({
          action: riskAgentActions,
          creatorType: riskAgentRuns.createdByType,
          creatorId: riskAgentRuns.createdById,
        })
        .from(riskAgentActions)
        .leftJoin(riskAgentRuns, eq(riskAgentActions.runId, riskAgentRuns.id))
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(asc(riskAgentActions.createdAt), asc(riskAgentActions.id))
        .limit(input.limit);
      return rows.map((row) => toAction(row.action, creatorOf(row)));
    },

    async enqueueOutbox(row) {
      const inserted = await database
        .insert(riskAgentOutbox)
        .values(toOutboxValues(row))
        .onConflictDoNothing()
        .returning();
      if (inserted[0]) return toOutbox(inserted[0]);
      const replay = await database
        .select()
        .from(riskAgentOutbox)
        .where(eq(riskAgentOutbox.idempotencyKey, row.idempotencyKey))
        .limit(1);
      if (replay[0]) return toOutbox(replay[0]);
      throw new Error("Risk outbox insert conflicted without a resolvable row");
    },

    async claimOutbox(input) {
      if (input.limit <= 0) return [];
      return await database.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(riskAgentOutbox)
          .where(
            and(eq(riskAgentOutbox.status, "pending"), lte(riskAgentOutbox.availableAt, input.now)),
          )
          .orderBy(asc(riskAgentOutbox.availableAt), asc(riskAgentOutbox.createdAt))
          .limit(input.limit)
          .for("update", { skipLocked: true });
        if (rows.length === 0) return [];
        const ids = rows.map((row) => row.id);
        const leaseUntil = new Date(input.now.getTime() + OUTBOX_LEASE_MS);
        const claimed = await tx
          .update(riskAgentOutbox)
          .set({
            status: "processing",
            attempts: sql`${riskAgentOutbox.attempts} + 1`,
            // While processing, availableAt is the lease expiry: the row is
            // invisible to another claim until then, and a crashed worker's
            // lease naturally expires.
            availableAt: leaseUntil,
          })
          .where(inArray(riskAgentOutbox.id, ids))
          .returning();
        const byId = new Map(claimed.map((row) => [row.id, row]));
        return ids.flatMap((id) => {
          const row = byId.get(id);
          return row ? [toOutbox(row)] : [];
        });
      });
    },

    async markOutbox(input) {
      const values: Partial<typeof riskAgentOutbox.$inferInsert> = { status: input.status };
      if (input.lastError !== undefined) values.lastError = input.lastError;
      // null keeps the current value: availableAt is NOT NULL and a dead row is
      // identified by status/processedAt instead.
      if (input.availableAt !== undefined && input.availableAt !== null) {
        values.availableAt = input.availableAt;
      }
      if (input.processedAt !== undefined) values.processedAt = input.processedAt;
      await database.update(riskAgentOutbox).set(values).where(eq(riskAgentOutbox.id, input.id));
    },

    async listNextActions(input) {
      const limit = Math.max(0, Math.floor(input.limit));
      if (limit === 0) return [];
      const now = input.now;
      const candidates: { item: RiskNextActionItem; sortAt: Date }[] = [];

      // (a) Actions waiting for a human eye.
      const proposed = await database
        .select()
        .from(riskAgentActions)
        .where(eq(riskAgentActions.status, "proposed"))
        .orderBy(asc(riskAgentActions.createdAt))
        .limit(limit);
      for (const action of proposed) {
        candidates.push({
          item: {
            kind: "approval",
            priority: nextActionPriority("approval"),
            title: `Review ${action.actionType.replaceAll("_", " ")} action`,
            href: `/risk/approvals/${action.id}`,
            actionId: action.id,
            runId: action.runId,
            createdAt: action.createdAt,
          },
          sortAt: action.createdAt,
        });
      }

      // (b) Recently failed or cancelled runs.
      const recentFloor = new Date(now.getTime() - FAILED_RUN_WINDOW_MS);
      const failedRuns = await database
        .select()
        .from(riskAgentRuns)
        .where(
          and(
            inArray(riskAgentRuns.status, ["failed", "cancelled"]),
            gte(riskAgentRuns.updatedAt, recentFloor),
          ),
        )
        .orderBy(desc(riskAgentRuns.updatedAt))
        .limit(limit);
      for (const run of failedRuns) {
        candidates.push({
          item: {
            kind: "failed_run",
            priority: nextActionPriority("failed_run"),
            title: `Inspect ${run.status} run ${run.id}`,
            href: `/risk/agents/${run.id}`,
            runId: run.id,
            createdAt: run.createdAt,
          },
          sortAt: run.updatedAt,
        });
      }

      // (c) Open queue items at or near their SLA.
      const slaHorizon = new Date(now.getTime() + SLA_NEAR_MS);
      const queueRows = await database
        .select()
        .from(analystQueue)
        .where(
          and(
            inArray(analystQueue.status, [...OPEN_QUEUE_STATUSES]),
            isNotNull(analystQueue.slaDueAt),
            lte(analystQueue.slaDueAt, slaHorizon),
          ),
        )
        .orderBy(asc(analystQueue.slaDueAt))
        .limit(limit);
      for (const queue of queueRows) {
        const dueAt = queue.slaDueAt;
        if (!dueAt) continue;
        const overdue = dueAt.getTime() <= now.getTime();
        const kind = overdue ? ("sla_overdue" as const) : ("sla_near" as const);
        candidates.push({
          item: {
            kind,
            priority: nextActionPriority(kind),
            title: overdue
              ? `Queue item ${queue.id} is past its SLA`
              : `Queue item ${queue.id} is due within 2 hours`,
            href: `/risk/queue/${queue.id}`,
            queueId: queue.id,
            createdAt: queue.flaggedAt,
          },
          sortAt: dueAt,
        });
      }

      // (d) Agents disabled while work is still queued/running.
      const states = await database
        .select()
        .from(riskControlState)
        .where(eq(riskControlState.id, STATE_ID))
        .limit(1);
      const control = states[0];
      if (control && !control.agentsEnabled) {
        const active = await database
          .select({ id: riskAgentRuns.id, createdAt: riskAgentRuns.createdAt })
          .from(riskAgentRuns)
          .where(inArray(riskAgentRuns.status, ["queued", "dispatching", "running"]))
          .orderBy(desc(riskAgentRuns.createdAt))
          .limit(1);
        if (active[0]) {
          candidates.push({
            item: {
              kind: "stale_control",
              priority: nextActionPriority("stale_control"),
              title: "Risk agents are off while runs are waiting",
              href: "/risk/control",
              runId: active[0].id,
              createdAt: active[0].createdAt,
            },
            sortAt: control.updatedAt,
          });
        }
      }

      return candidates
        .sort(
          (left, right) =>
            left.item.priority - right.item.priority ||
            left.sortAt.getTime() - right.sortAt.getTime() ||
            left.item.href.localeCompare(right.item.href),
        )
        .slice(0, limit)
        .map((candidate) => candidate.item);
    },
  };
}
