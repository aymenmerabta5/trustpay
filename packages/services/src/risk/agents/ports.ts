// Ports and durable record shapes for the risk control plane service.
//
// The service in `service.ts` is pure orchestration over these interfaces: it
// never imports the database, the harness or an HTTP client. The Postgres
// store, the harness dispatcher, the action executor and the event sink are
// implemented by adapters in `packages/api` and composed at the transport.
//
// Record fields mirror `packages/database/src/schema/risk-agents.ts` so the
// Postgres adapter is a straight mapping. Two control-plane-only fields are
// projections the adapter derives rather than columns:
// - `approvals`: every human eye collected so far (persisted under
//   `result.approvals` until execution replaces `result` with the receipt);
// - `proposerType`/`proposerId`: derived from the run creator, or from the
//   explicit human proposer of a run-less action.
//
// No `server-only`, database, harness or network import lives in this folder.

import type {
  RiskActionReversibility,
  RiskActionRiskLevel,
  RiskActionStatus,
  RiskActionType,
  RiskAgentBudget,
  RiskAgentRunStatus,
  RiskAgentTier,
  RiskAgentUsage,
  RiskApprover,
  RiskControlState,
  RiskNextActionKind,
  RiskProposerType,
  RiskTargetType,
} from "./contracts";

// --- Typed errors --------------------------------------------------------

/**
 * Error vocabulary of the control plane (plan §7.4). `RISK_ACTION_STALE` is
 * also the 409 for an optimistic-concurrency conflict: a control-state version
 * mismatch or an illegal run/action state transition is a stale observation.
 */
export const RISK_AGENT_ERROR_CODES = [
  "RISK_AGENT_DISABLED",
  "RISK_AGENT_FORBIDDEN",
  "RISK_AGENT_BUDGET_EXCEEDED",
  "RISK_AGENT_RUN_NOT_FOUND",
  "RISK_AGENT_RUN_CANCELLED",
  "RISK_ACTION_NOT_ALLOWED",
  "RISK_ACTION_STALE",
  "RISK_ACTION_ALREADY_EXECUTED",
  "RISK_ACTION_NOT_REVERSIBLE",
  "RISK_APPROVAL_REQUIRED",
  "RISK_APPROVAL_FOUR_EYES",
  "RISK_APPROVAL_EXPIRED",
] as const;

export type RiskAgentErrorCode = (typeof RISK_AGENT_ERROR_CODES)[number];

export class RiskAgentError<TCode extends RiskAgentErrorCode = RiskAgentErrorCode> extends Error {
  readonly code: TCode;
  readonly meta?: Record<string, unknown>;

  constructor(
    code: TCode,
    message: string,
    options?: { cause?: unknown; meta?: Record<string, unknown> },
  ) {
    super(message);
    this.name = "RiskAgentError";
    this.code = code;
    if (options?.cause !== undefined) this.cause = options.cause;
    if (options?.meta !== undefined) this.meta = options.meta;
  }
}

export function isRiskAgentError(error: unknown): error is RiskAgentError {
  return error instanceof RiskAgentError;
}

// --- Vocabulary ----------------------------------------------------------

export const RISK_OUTBOX_TOPICS = ["agent.dispatch", "agent.cancel", "action.execute"] as const;

export type RiskOutboxTopic = (typeof RISK_OUTBOX_TOPICS)[number];

export const RISK_OUTBOX_STATUSES = ["pending", "processing", "done", "failed", "dead"] as const;

export type RiskOutboxStatus = (typeof RISK_OUTBOX_STATUSES)[number];

/** What created the run (schema check constraint values). */
export type RiskRunTrigger = "queue" | "case" | "schedule" | "manual" | "incident";

export type RiskRunSubjectType = "queue" | "case" | "portfolio";

export type RiskCreatedByType = "system" | "user";

export type RiskStepKind = "model" | "tool" | "approval" | "note" | "error" | "control";

export type RiskStepStatus = "ok" | "error" | "cancelled";

export type RiskEventSeverity = "info" | "warning" | "critical";

export type RiskEventActorType = "agent" | "user" | "system";

// --- Durable records -----------------------------------------------------

/** `risk_agent_runs` row. */
export interface RiskAgentRunRecord {
  id: string;
  tier: RiskAgentTier;
  trigger: RiskRunTrigger;
  /** Stable Eve continuation address; one active run may own it. */
  address: string;
  harnessSessionId: string | null;
  status: RiskAgentRunStatus;
  subjectType: RiskRunSubjectType | null;
  /** Internal queue/case id or the scope hash; never raw PII. */
  subjectId: string | null;
  scope: Record<string, unknown>;
  inputHash: string;
  idempotencyKey: string;
  model: string | null;
  promptVersion: string;
  policyVersion: string | null;
  budget: RiskAgentBudget;
  usage: RiskAgentUsage;
  outcome: Record<string, unknown> | null;
  error: string | null;
  createdByType: RiskCreatedByType;
  /** `system:risk-agent` or a user id. */
  createdById: string;
  attempts: number;
  leaseUntil: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  cancelledBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** `risk_agent_steps` row. */
export interface RiskAgentStepRecord {
  id: string;
  runId: string;
  /** Monotonic step number within the run. */
  seq: number;
  /** Eve `ctx.callId`; the tool-call idempotency key. */
  callId: string | null;
  kind: RiskStepKind;
  name: string;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  status: RiskStepStatus;
  durationMs: number;
  tokenIn: number;
  tokenOut: number;
  costMinor: number;
  error: string | null;
  traceId: string | null;
  createdAt: Date;
}

/** `risk_agent_actions` row plus the approval/proposer projections above. */
export interface RiskAgentActionRecord {
  id: string;
  runId: string | null;
  stepId: string | null;
  actionType: RiskActionType;
  targetType: RiskTargetType;
  targetId: string;
  payload: Record<string, unknown>;
  /** Approval binds to this hash; any payload change invalidates it. */
  payloadHash: string;
  riskLevel: RiskActionRiskLevel;
  reversibility: RiskActionReversibility;
  status: RiskActionStatus;
  approvalRequired: boolean;
  /** Every distinct human eye collected so far (adapters: `result.approvals`). */
  approvals: readonly RiskApprover[];
  approvedBy: string | null;
  approvedAt: Date | null;
  deniedBy: string | null;
  deniedAt: Date | null;
  approvalReason: string | null;
  executedAt: Date | null;
  executedBy: string | null;
  revokedAt: Date | null;
  revokedBy: string | null;
  revokeReason: string | null;
  compensationActionId: string | null;
  /** Executor receipt after execution; pre-execution adapter metadata otherwise. */
  result: Record<string, unknown> | null;
  error: string | null;
  idempotencyKey: string;
  expiresAt: Date;
  /** Who proposed the action; an agent proposal never counts as an approval eye. */
  proposerType: RiskProposerType;
  proposerId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** `risk_agent_outbox` row. */
export interface RiskAgentOutboxRecord {
  id: string;
  topic: RiskOutboxTopic;
  /** queue | case | action | run */
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  idempotencyKey: string;
  status: RiskOutboxStatus;
  availableAt: Date;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
  processedAt: Date | null;
}

/** Input of `risk_control_events`; the store assigns `seq`, `id` and `createdAt`. */
export interface RiskControlEventInput {
  eventType: string;
  severity: RiskEventSeverity;
  actorType: RiskEventActorType;
  /** User id, `system:risk-agent`, `system:action-executor`... */
  actorId: string;
  runId?: string | null;
  actionId?: string | null;
  queueId?: string | null;
  caseId?: string | null;
  title: string;
  summary: string;
  /** Redacted, small projection; never raw rows or PII. */
  payload?: Record<string, unknown>;
  href?: string | null;
}

/** `risk_control_events` row: the append-only SSE feed. */
export interface RiskControlEventRecord extends RiskControlEventInput {
  seq: number;
  id: string;
  createdAt: Date;
}

/** One deterministic item of the Mission Control "next actions" panel. */
export interface RiskNextActionItem {
  kind: RiskNextActionKind;
  /** Lower number = more urgent (`nextActionPriority`). */
  priority: number;
  title: string;
  href: string;
  runId?: string | null;
  actionId?: string | null;
  queueId?: string | null;
  caseId?: string | null;
  createdAt: Date;
}

// --- Store patches and filters ------------------------------------------

/** Fields a kill-switch update may change; `version` is owned by the store. */
export type RiskControlStatePatch = Partial<
  Pick<
    RiskControlState,
    | "agentsEnabled"
    | "tier2Enabled"
    | "tier3Enabled"
    | "actionsEnabled"
    | "autoDispatchEnabled"
    | "maxConcurrentRuns"
    | "maxRunsPerHour"
    | "dailyBudgetMinor"
    | "spentTodayMinor"
  >
>;

export type RiskAgentRunPatch = Partial<
  Pick<
    RiskAgentRunRecord,
    | "status"
    | "harnessSessionId"
    | "attempts"
    | "leaseUntil"
    | "startedAt"
    | "completedAt"
    | "cancelledAt"
    | "cancelledBy"
    | "usage"
    | "outcome"
    | "error"
    | "updatedAt"
  >
>;

export type RiskAgentActionPatch = Partial<
  Pick<
    RiskAgentActionRecord,
    | "status"
    | "approvals"
    | "approvedBy"
    | "approvedAt"
    | "deniedBy"
    | "deniedAt"
    | "approvalReason"
    | "executedAt"
    | "executedBy"
    | "revokedAt"
    | "revokedBy"
    | "revokeReason"
    | "compensationActionId"
    | "result"
    | "error"
    | "updatedAt"
  >
>;

export interface RiskRunListFilter {
  tier?: RiskAgentTier;
  statuses?: readonly RiskAgentRunStatus[];
  subjectType?: RiskRunSubjectType;
  subjectId?: string;
  limit: number;
}

export interface RiskActionListFilter {
  statuses?: readonly RiskActionStatus[];
  runId?: string;
  targetType?: RiskTargetType;
  targetId?: string;
  limit: number;
}

// --- Ports ---------------------------------------------------------------

/**
 * Durable ledger. The Postgres adapter uses transactions and
 * `FOR UPDATE SKIP LOCKED`; the in-memory fake in tests behaves the same way.
 */
export interface RiskControlStore {
  getState(): Promise<RiskControlState>;

  /** Conditional on `version = expectedVersion`; `null` means a conflict. */
  updateState(input: {
    patch: RiskControlStatePatch;
    expectedVersion: number;
    updatedBy: string;
    updatedAt: Date;
    reason: string | null;
  }): Promise<RiskControlState | null>;

  appendEvent(
    event: RiskControlEventInput & { id: string; createdAt: Date },
  ): Promise<RiskControlEventRecord>;

  /** Events ordered by `seq`, strictly after the cursor. */
  listEvents(after: number, limit: number): Promise<readonly RiskControlEventRecord[]>;

  /**
   * Insert a run. The unique idempotency key makes this safe to retry: a
   * duplicate returns the existing row with `created: false`.
   */
  createRun(run: RiskAgentRunRecord): Promise<{ run: RiskAgentRunRecord; created: boolean }>;

  getRun(runId: string): Promise<RiskAgentRunRecord | null>;

  /** Active (queued/dispatching/running/waiting_approval) run for an address. */
  findActiveRunByAddress(address: string): Promise<RiskAgentRunRecord | null>;

  findActiveRunBySessionId(sessionId: string): Promise<RiskAgentRunRecord | null>;

  listRuns(filter: RiskRunListFilter): Promise<readonly RiskAgentRunRecord[]>;

  /** Conditional on `expectedStatus` when provided; `null` means it lost the race. */
  updateRun(input: {
    id: string;
    expectedStatus?: RiskAgentRunStatus;
    patch: RiskAgentRunPatch;
  }): Promise<RiskAgentRunRecord | null>;

  appendStep(step: RiskAgentStepRecord): Promise<RiskAgentStepRecord>;

  listSteps(runId: string): Promise<readonly RiskAgentStepRecord[]>;

  /** Insert an action; a duplicate idempotency key returns the existing row. */
  createAction(
    action: RiskAgentActionRecord,
  ): Promise<{ action: RiskAgentActionRecord; created: boolean }>;

  getAction(actionId: string): Promise<RiskAgentActionRecord | null>;

  /** Conditional claim: `null` when the current status is not in `expectedStatuses`. */
  updateAction(input: {
    id: string;
    expectedStatuses: readonly RiskActionStatus[];
    patch: RiskAgentActionPatch;
  }): Promise<RiskAgentActionRecord | null>;

  listActions(filter: RiskActionListFilter): Promise<readonly RiskAgentActionRecord[]>;

  /** Actions awaiting a human, ordered oldest first. */
  listApprovals(input: {
    statuses?: readonly RiskActionStatus[];
    limit: number;
    now: Date;
  }): Promise<readonly RiskAgentActionRecord[]>;

  /** Insert an outbox row; the unique idempotency key returns the existing row. */
  enqueueOutbox(row: RiskAgentOutboxRecord): Promise<RiskAgentOutboxRecord>;

  /**
   * Claim up to `limit` available rows (`pending` and `availableAt <= now`),
   * atomically marking them `processing` and incrementing `attempts`.
   */
  claimOutbox(input: { limit: number; now: Date }): Promise<readonly RiskAgentOutboxRecord[]>;

  markOutbox(input: {
    id: string;
    status: RiskOutboxStatus;
    lastError?: string | null;
    availableAt?: Date | null;
    processedAt?: Date | null;
  }): Promise<void>;

  /** Deterministic priority list for Mission Control. */
  listNextActions(input: { now: Date; limit: number }): Promise<readonly RiskNextActionItem[]>;
}

/** Server-to-harness boundary (custom `risk` channel). */
export interface RiskAgentDispatcher {
  dispatch(input: {
    runId: string;
    address: string;
    message: string;
    budget: RiskAgentBudget;
  }): Promise<{ sessionId: string }>;

  cancel(input: { runId: string; address: string }): Promise<void>;
}

/** Identity handed to the executor adapter that performs the owning service call. */
export interface RiskExecutionActor {
  actorType: "system" | "user";
  actorId: string;
  role?: string | null;
}

/** Maps one allowlisted action to the owning TrustPay service. */
export interface RiskActionExecutor {
  execute(
    action: RiskAgentActionRecord,
    actor: RiskExecutionActor,
  ): Promise<{ receipt: Record<string, unknown> }>;

  revoke(
    action: RiskAgentActionRecord,
    actor: RiskExecutionActor,
    reason: string,
  ): Promise<{ receipt: Record<string, unknown> }>;
}

/**
 * Optional fan-out for the operational feed (SSE bridge, audit mirror). The
 * store stays the source of truth: it appends first, then the sink observes
 * the persisted event.
 */
export interface RiskControlEventSink {
  record(event: RiskControlEventRecord): Promise<void>;
}

export interface RiskControlClock {
  now(): Date;
}

export interface RiskControlIds {
  id(): string;
}
