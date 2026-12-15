import {
  bigint,
  bigserial,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * Risk agent control plane (docs/trustpay/RISK-TIERS-0-3-CONTROL-PLANE.md §5).
 *
 * Durable run/step/action ledger, the dispatch outbox, the append-only control
 * event feed and the singleton kill-switch state. No agent executes a side
 * effect directly: it proposes an action row, a human approves it, and the
 * executor claims it once. Status columns are text guarded by named check
 * constraints that mirror the state machines in the plan; jsonb payloads are
 * redacted and size-capped at write time (never raw PII).
 */

/** Per-run limits enforced by the dispatcher and the tool gateway. */
export type RiskAgentRunBudget = {
  maxSteps?: number;
  maxTokens?: number;
  maxCostMinor?: number;
  maxWallClockMs?: number;
};

/** Actual consumption recorded while the run executes. */
export type RiskAgentRunUsage = {
  steps?: number;
  tokensIn?: number;
  tokensOut?: number;
  costMinor?: number;
  durationMs?: number;
};

export const riskAgentRuns = pgTable(
  "risk_agent_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** tier2 = one case/queue item; tier3 = one population/window sweep. */
    tier: text("tier").notNull(),
    /** What created the run: queue, case, schedule, manual or incident. */
    trigger: text("trigger").notNull(),
    /** Stable Eve continuation address; one active run may own it. */
    address: text("address").notNull(),
    /** Session returned by the risk channel; released when the run ends. */
    harnessSessionId: text("harness_session_id"),
    status: text("status").notNull().default("queued"),
    /** queue | case | portfolio (nullable for ad-hoc runs). */
    subjectType: text("subject_type"),
    /** Internal queue/case id; never raw PII. */
    subjectId: text("subject_id"),
    /** Normalized filters/window (Tier 3) or subject snapshot (Tier 2). */
    scope: jsonb("scope").$type<Record<string, unknown>>().notNull().default({}),
    /** Hash of the input snapshot; a material change creates a new run. */
    inputHash: text("input_hash").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    /** Pinned model id, when the runtime selects one. */
    model: text("model"),
    /** Hash/version of the skill instructions used for this run. */
    promptVersion: text("prompt_version").notNull(),
    policyVersion: text("policy_version"),
    budget: jsonb("budget").$type<RiskAgentRunBudget>().notNull().default({}),
    usage: jsonb("usage").$type<RiskAgentRunUsage>().notNull().default({}),
    /** Structured recommendation/report; redacted. */
    outcome: jsonb("outcome").$type<Record<string, unknown>>(),
    /** Safe error code/message, never a stack trace or secret. */
    error: text("error"),
    /** system | user */
    createdByType: text("created_by_type").notNull(),
    /** `system:risk-agent` or a user id. */
    createdById: text("created_by_id").notNull(),
    attempts: integer("attempts").notNull().default(0),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledBy: text("cancelled_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("risk_agent_runs_idempotency_uidx").on(table.idempotencyKey),
    index("risk_agent_runs_status_created_idx").on(table.status, table.createdAt),
    index("risk_agent_runs_tier_status_idx").on(table.tier, table.status),
    index("risk_agent_runs_subject_idx").on(table.subjectType, table.subjectId),
    // One active turn per continuation address...
    uniqueIndex("risk_agent_runs_address_active_uidx")
      .on(table.address)
      .where(sql`${table.status} in ('queued', 'dispatching', 'running', 'waiting_approval')`),
    // ...and one active run per harness session; a completed run releases it.
    uniqueIndex("risk_agent_runs_harness_session_active_uidx")
      .on(table.harnessSessionId)
      .where(sql`${table.status} in ('queued', 'dispatching', 'running', 'waiting_approval')`),
    check("risk_agent_runs_tier_valid", sql`${table.tier} in ('tier2', 'tier3')`),
    check(
      "risk_agent_runs_trigger_valid",
      sql`${table.trigger} in ('queue', 'case', 'schedule', 'manual', 'incident')`,
    ),
    check(
      "risk_agent_runs_status_valid",
      sql`${table.status} in ('queued', 'dispatching', 'running', 'waiting_approval', 'completed', 'failed', 'cancelled', 'expired')`,
    ),
    check(
      "risk_agent_runs_subject_type_valid",
      sql`${table.subjectType} is null or ${table.subjectType} in ('queue', 'case', 'portfolio')`,
    ),
    check(
      "risk_agent_runs_created_by_type_valid",
      sql`${table.createdByType} in ('system', 'user')`,
    ),
    check("risk_agent_runs_attempts_non_negative", sql`${table.attempts} >= 0`),
  ],
);

export const riskAgentSteps = pgTable(
  "risk_agent_steps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => riskAgentRuns.id, { onDelete: "cascade" }),
    /** Monotonic step number within the run. */
    seq: integer("seq").notNull(),
    /** Eve ctx.callId; the tool-call idempotency key. */
    callId: text("call_id"),
    /** model | tool | approval | note | error | control */
    kind: text("kind").notNull(),
    /** Tool or model step name. */
    name: text("name").notNull(),
    /** Redacted, size-capped. */
    input: jsonb("input").$type<Record<string, unknown>>().notNull().default({}),
    /** Redacted, size-capped. */
    output: jsonb("output").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull(),
    durationMs: integer("duration_ms").notNull().default(0),
    tokenIn: integer("token_in").notNull().default(0),
    tokenOut: integer("token_out").notNull().default(0),
    costMinor: bigint("cost_minor", { mode: "number" }).notNull().default(0),
    error: text("error"),
    traceId: text("trace_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("risk_agent_steps_run_seq_uidx").on(table.runId, table.seq),
    // A tool call is recorded once per run; a duplicate returns the prior result.
    uniqueIndex("risk_agent_steps_run_call_uidx")
      .on(table.runId, table.callId)
      .where(sql`${table.callId} is not null`),
    index("risk_agent_steps_run_created_idx").on(table.runId, table.createdAt),
    check(
      "risk_agent_steps_kind_valid",
      sql`${table.kind} in ('model', 'tool', 'approval', 'note', 'error', 'control')`,
    ),
    check("risk_agent_steps_status_valid", sql`${table.status} in ('ok', 'error', 'cancelled')`),
  ],
);

export const riskAgentActions = pgTable(
  "risk_agent_actions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Null for actions proposed by a human outside a run. */
    runId: uuid("run_id").references(() => riskAgentRuns.id, { onDelete: "set null" }),
    /** Proposal step that produced this action. */
    stepId: uuid("step_id").references(() => riskAgentSteps.id, { onDelete: "set null" }),
    actionType: text("action_type").notNull(),
    targetType: text("target_type").notNull(),
    /** Masked/hashed in projections; the executor resolves the real target. */
    targetId: text("target_id").notNull(),
    /** Canonical action parameters; approval binds to their hash. */
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    payloadHash: text("payload_hash").notNull(),
    riskLevel: text("risk_level").notNull(),
    reversibility: text("reversibility").notNull(),
    status: text("status").notNull().default("proposed"),
    approvalRequired: boolean("approval_required").notNull().default(true),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    deniedBy: text("denied_by"),
    deniedAt: timestamp("denied_at", { withTimezone: true }),
    /** Required for medium risk and above. */
    approvalReason: text("approval_reason"),
    executedAt: timestamp("executed_at", { withTimezone: true }),
    executedBy: text("executed_by"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: text("revoked_by"),
    revokeReason: text("revoke_reason"),
    /** Undo/compensation receipt linked back to the original action. */
    compensationActionId: uuid("compensation_action_id").references(
      (): AnyPgColumn => riskAgentActions.id,
      { onDelete: "set null" },
    ),
    /** Executor receipt (result diff, audit log id); redacted. */
    result: jsonb("result").$type<Record<string, unknown>>(),
    error: text("error"),
    idempotencyKey: text("idempotency_key").notNull(),
    /** Approval expiry; an expired action never executes. */
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("risk_agent_actions_idempotency_uidx").on(table.idempotencyKey),
    index("risk_agent_actions_status_expires_idx").on(table.status, table.expiresAt),
    index("risk_agent_actions_target_idx").on(table.targetType, table.targetId),
    index("risk_agent_actions_run_idx").on(table.runId),
    index("risk_agent_actions_created_idx").on(table.createdAt),
    check(
      "risk_agent_actions_status_valid",
      sql`${table.status} in ('proposed', 'approved', 'executing', 'executed', 'denied', 'revoked', 'failed', 'expired', 'superseded')`,
    ),
    check(
      "risk_agent_actions_risk_level_valid",
      sql`${table.riskLevel} in ('low', 'medium', 'high', 'critical')`,
    ),
    check(
      "risk_agent_actions_reversibility_valid",
      sql`${table.reversibility} in ('reversible', 'compensable', 'irreversible')`,
    ),
    check(
      "risk_agent_actions_compensation_not_self",
      sql`${table.compensationActionId} is null or ${table.compensationActionId} <> ${table.id}`,
    ),
  ],
);

export const riskAgentOutbox = pgTable(
  "risk_agent_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** agent.dispatch | agent.cancel | action.execute */
    topic: text("topic").notNull(),
    /** queue | case | action | run */
    aggregateType: text("aggregate_type").notNull(),
    aggregateId: text("aggregate_id").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    idempotencyKey: text("idempotency_key").notNull(),
    status: text("status").notNull().default("pending"),
    /** Backoff: the worker claims rows where availableAt <= now(). */
    availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("risk_agent_outbox_idempotency_uidx").on(table.idempotencyKey),
    index("risk_agent_outbox_status_available_idx").on(table.status, table.availableAt),
    check(
      "risk_agent_outbox_status_valid",
      sql`${table.status} in ('pending', 'processing', 'done', 'failed', 'dead')`,
    ),
  ],
);

export const riskControlEvents = pgTable(
  "risk_control_events",
  {
    /** Monotonic SSE cursor; `id` is the stable external id. */
    seq: bigserial("seq", { mode: "number" }).primaryKey(),
    id: uuid("id").notNull().defaultRandom(),
    /** e.g. agent.action.proposed */
    eventType: text("event_type").notNull(),
    severity: text("severity").notNull(),
    /** agent | user | system */
    actorType: text("actor_type").notNull(),
    /** User id or `system:risk-agent`. */
    actorId: text("actor_id").notNull(),
    /** Correlation ids are soft references: the feed outlives its subjects. */
    runId: text("run_id"),
    actionId: text("action_id"),
    queueId: text("queue_id"),
    caseId: text("case_id"),
    /** Redacted, human-readable. */
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    /** Redacted, small projection; never raw DB rows. */
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    href: text("href"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("risk_control_events_id_uidx").on(table.id),
    index("risk_control_events_created_idx").on(table.createdAt),
    index("risk_control_events_run_idx").on(table.runId),
    index("risk_control_events_action_idx").on(table.actionId),
    index("risk_control_events_type_created_idx").on(table.eventType, table.createdAt),
    check(
      "risk_control_events_severity_valid",
      sql`${table.severity} in ('info', 'warning', 'critical')`,
    ),
    check(
      "risk_control_events_actor_type_valid",
      sql`${table.actorType} in ('agent', 'user', 'system')`,
    ),
  ],
);

/**
 * Singleton kill-switch/budget row (`id = 'default'`). Every switch defaults to
 * off and every cap to zero: the control plane fails closed until an operator
 * seeds budgets and enables a tier.
 */
export const riskControlState = pgTable(
  "risk_control_state",
  {
    id: text("id").primaryKey().default("default"),
    agentsEnabled: boolean("agents_enabled").notNull().default(false),
    tier2Enabled: boolean("tier2_enabled").notNull().default(false),
    tier3Enabled: boolean("tier3_enabled").notNull().default(false),
    actionsEnabled: boolean("actions_enabled").notNull().default(false),
    autoDispatchEnabled: boolean("auto_dispatch_enabled").notNull().default(false),
    maxConcurrentRuns: integer("max_concurrent_runs").notNull().default(0),
    maxRunsPerHour: integer("max_runs_per_hour").notNull().default(0),
    dailyBudgetMinor: bigint("daily_budget_minor", { mode: "number" }).notNull().default(0),
    /** Reset by the daily budget job. */
    spentTodayMinor: bigint("spent_today_minor", { mode: "number" }).notNull().default(0),
    updatedBy: text("updated_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    reason: text("reason"),
    /** Optimistic concurrency: updates must match the observed version. */
    version: integer("version").notNull().default(0),
  },
  (table) => [
    check("risk_control_state_singleton", sql`${table.id} = 'default'`),
    check(
      "risk_control_state_counters_non_negative",
      sql`${table.maxConcurrentRuns} >= 0 and ${table.maxRunsPerHour} >= 0 and ${table.dailyBudgetMinor} >= 0 and ${table.spentTodayMinor} >= 0 and ${table.version} >= 0`,
    ),
  ],
);
