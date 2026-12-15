// Risk control plane service: orchestration over the ports in `ports.ts`.
//
// This is the framework-free application layer of
// docs/trustpay/RISK-TIERS-0-3-CONTROL-PLANE.md §6. Every method takes the
// staff actor explicitly, checks the shipped safety permission, and records an
// append-only control event for each mutation. Policy (Tier 2 gate, addresses,
// four-eyes matrix, action registry, budget and next-action ordering) stays in
// `policy.ts`; legal run/action transitions stay in `state.ts`.
//
// No `server-only`, database, harness, fetch or provider SDK import.

import { hasSafetyPermission, type SafetyPermission } from "../../safety/rbac";
import { canonicalJson, sha256Hex } from "../fraud/reproducibility";
import type {
  RiskActionRiskLevel,
  RiskActionStatus,
  RiskActionType,
  RiskActor,
  RiskAgentBudget,
  RiskAgentRunStatus,
  RiskAgentTier,
  RiskAgentUsage,
  RiskApprover,
  RiskApproverRole,
  RiskCaseStatus,
  RiskControlState,
  RiskTargetType,
} from "./contracts";
import {
  RISK_ACTION_DEFINITIONS,
  canAgentProposeAction,
  requiresFourEyes,
  tier2Address,
  tier2QueueAddress,
  tier3Address,
} from "./policy";
import { assertRunTransition, canRevokeAction, isActiveRunStatus } from "./state";
import {
  RiskAgentError,
  type RiskActionExecutor,
  type RiskAgentActionRecord,
  type RiskAgentDispatcher,
  type RiskAgentOutboxRecord,
  type RiskAgentRunRecord,
  type RiskAgentStepRecord,
  type RiskControlClock,
  type RiskControlEventInput,
  type RiskControlEventRecord,
  type RiskControlEventSink,
  type RiskControlIds,
  type RiskControlStatePatch,
  type RiskControlStore,
  type RiskEventSeverity,
  type RiskExecutionActor,
  type RiskNextActionItem,
  type RiskStepKind,
  type RiskStepStatus,
} from "./ports";

// --- Defaults ------------------------------------------------------------

/** Per-run budgets from plan §8.6; composition may override per tier. */
const DEFAULT_TIER_BUDGETS: Readonly<Record<RiskAgentTier, RiskAgentBudget>> = {
  tier2: {
    maxSteps: 20,
    maxToolCalls: 15,
    maxTokens: 60_000,
    maxWallClockMs: 5 * 60_000,
    maxCostMinor: 50,
  },
  tier3: {
    maxSteps: 40,
    maxToolCalls: 30,
    maxTokens: 150_000,
    maxWallClockMs: 30 * 60_000,
    maxCostMinor: 500,
  },
};

const DEFAULT_PROMPT_VERSION = "risk-control/v1";
const DEFAULT_PAGE_LIMIT = 50;
const DEFAULT_APPROVAL_LIMIT = 50;
const MAX_PAGE_LIMIT = 200;
const DEFAULT_DISPATCH_BATCH = 10;
const DEFAULT_EXECUTION_BATCH = 10;
const DEFAULT_MAX_DISPATCH_ATTEMPTS = 3;
const DISPATCH_LEASE_MS = 60_000;
const DISPATCH_BACKOFF_MS = 60_000;
const MAX_DISPATCH_BACKOFF_MS = 15 * 60_000;
const KILL_SWITCH_RETRY_MS = 15 * 60_000;
const BUDGET_RETRY_MS = 60 * 60_000;
const NEXT_ACTION_LIMIT = 20;
const SYSTEM_AGENT_ACTOR = "system:risk-agent";
const SYSTEM_EXECUTOR_ACTOR = "system:action-executor";
/** Plan §4.7: approvals expire (default 24 h) and never auto-execute. */
const DEFAULT_ACTION_APPROVAL_TTL_MS = 24 * 60 * 60_000;
/** Registry role floor order: analyst < admin < superAdmin (plan §6.3, §11.2). */
const APPROVER_ROLE_RANK: Readonly<Record<RiskApproverRole, number>> = {
  analyst: 1,
  admin: 2,
  superAdmin: 3,
};
/**
 * Plan §4.2/§11.2: `action:revoke` is granted to analysts, but the permission
 * matrix is a ceiling. Revocation follows the same risk ladder as approval:
 * analyst up to medium, admin up to high, superAdmin all.
 */
const REVOKE_RISK_CEILING: Readonly<Record<RiskApproverRole, number>> = {
  analyst: 1,
  admin: 2,
  superAdmin: 3,
};
const RISK_LEVEL_RANK: Readonly<Record<RiskActionRiskLevel, number>> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};
const STEP_KINDS: readonly RiskStepKind[] = [
  "model",
  "tool",
  "approval",
  "note",
  "error",
  "control",
];
const STEP_STATUSES: readonly RiskStepStatus[] = ["ok", "error", "cancelled"];
/** Plan §9.5: a run may fail before dispatch, during dispatch or while active. */
const FAILABLE_RUN_STATUSES: readonly RiskAgentRunStatus[] = [
  "queued",
  "dispatching",
  "running",
  "waiting_approval",
];
/** Run statuses in which the agent may still call tools (plan §7.2). */
const TOOL_CALLABLE_RUN_STATUSES: readonly RiskAgentRunStatus[] = ["running", "waiting_approval"];

function zeroUsage(): RiskAgentUsage {
  return { steps: 0, toolCalls: 0, tokens: 0, costMinor: 0, elapsedMs: 0 };
}

// --- Input/result contracts ---------------------------------------------

export interface UpdateControlStateInput {
  actor: RiskActor;
  expectedVersion: number;
  patch: RiskControlStatePatch;
  reason: string;
}

export interface RecordControlEventInput {
  actor: RiskActor;
  eventType: string;
  severity?: RiskEventSeverity;
  title: string;
  summary: string;
  payload?: Record<string, unknown>;
  href?: string | null;
  runId?: string | null;
  actionId?: string | null;
  queueId?: string | null;
  caseId?: string | null;
}

export interface ListEventsInput {
  actor: RiskActor;
  /** SSE cursor: return events with `seq > after`. */
  after?: number;
  limit?: number;
}

export interface ListRunsInput {
  actor: RiskActor;
  tier?: RiskAgentTier;
  status?: RiskAgentRunStatus;
  subjectType?: "queue" | "case" | "portfolio";
  subjectId?: string;
  limit?: number;
}

export interface GetRunInput {
  actor: RiskActor;
  runId: string;
}

export interface CancelRunInput {
  actor: RiskActor;
  runId: string;
  reason: string;
}

export interface RequestTier2Input {
  actor: RiskActor;
  queueId: string;
  caseKey?: string;
  /** Stable hash of the case snapshot; required with `caseKey`. */
  caseVersion?: string;
  /** Queue snapshot version; required when no case is materialized. */
  queueVersion?: string;
  /** When supplied, a closed case is rejected before a run is created. */
  caseStatus?: RiskCaseStatus;
  reason?: string;
}

export interface StartTier3SweepInput {
  actor: RiskActor;
  /** Normalized sweep filters; hashed into the continuation address. */
  scope: Record<string, unknown>;
  windowStart: Date | string;
  windowEnd: Date | string;
  reason?: string;
}

export interface ListApprovalsInput {
  actor: RiskActor;
  status?: RiskActionStatus;
  limit?: number;
}

export interface ActionDecisionInput {
  actor: RiskActor;
  actionId: string;
  reason: string;
}

export interface ListNextActionsInput {
  actor: RiskActor;
  limit?: number;
}

export interface DispatchPendingInput {
  limit?: number;
}

export interface ExecuteApprovedInput {
  limit?: number;
}

// --- Agent-facing lifecycle contracts (harness tool gateway) -------------

export interface RecordStepInput {
  runId: string;
  /** Eve `ctx.callId`; the (runId, callId) idempotency key. */
  callId: string;
  kind: RiskStepKind;
  name: string;
  /** Redacted by the caller; never logged by the service. */
  input?: Record<string, unknown>;
  /** Redacted by the caller; never logged by the service. */
  output?: Record<string, unknown>;
  status: RiskStepStatus;
  durationMs?: number;
  tokenIn?: number;
  tokenOut?: number;
  costMinor?: number;
  /** Safe error code, never a stack trace or secret. */
  error?: string | null;
  traceId?: string | null;
}

export interface ProposeActionInput {
  runId: string;
  actionType: RiskActionType;
  targetType: RiskTargetType;
  targetId: string;
  payload: Record<string, unknown>;
  /** Why the agent proposes this; required and stored with the action. */
  rationale: string;
}

export interface ProposeActionResult {
  action: RiskAgentActionRecord;
  /** False when the (run, type, target, payload hash) action already existed. */
  created: boolean;
}

export interface CompleteRunInput {
  runId: string;
  /** Structured recommendation/report; the gateway owns full schema validation. */
  outcome: Record<string, unknown>;
  /** Human-readable summary recorded with the outcome and the event. */
  summary: string;
}

export interface FailRunInput {
  runId: string;
  /** Safe error code (e.g. `HARNESS_TIMEOUT`). */
  code: string;
  /** Safe message; truncated and stored after the code. */
  message: string;
}

export interface RunDetail {
  run: RiskAgentRunRecord;
  steps: readonly RiskAgentStepRecord[];
  actions: readonly RiskAgentActionRecord[];
}

export interface DispatchPendingResult {
  claimed: number;
  dispatched: number;
  cancelled: number;
  skipped: number;
  failed: number;
}

export interface ExecuteApprovedResult {
  claimed: number;
  executed: number;
  failed: number;
  skipped: number;
}

export interface RiskControlServiceDependencies {
  store: RiskControlStore;
  dispatcher: RiskAgentDispatcher;
  executor: RiskActionExecutor;
  /** Optional feed fan-out; the store is always the source of truth. */
  events?: RiskControlEventSink;
  clock?: RiskControlClock;
  ids?: RiskControlIds;
  /** Skill/instructions version recorded on each run. */
  promptVersion?: string;
  /** Pinned model id recorded on each run. */
  model?: string | null;
  policyVersion?: string | null;
  /** Per-tier run budgets; defaults follow plan §8.6. */
  budgets?: Partial<Record<RiskAgentTier, RiskAgentBudget>>;
  /** Dispatch attempts before the outbox row is dead-lettered. */
  maxDispatchAttempts?: number;
  /** Canonical target-bound approval hash; must match the one used at proposal. */
  hashPayload?: (payload: Readonly<Record<string, unknown>>) => string;
  /** Brief sent to the harness for a run. */
  messageForRun?: (run: RiskAgentRunRecord) => string;
}

// --- Small pure helpers --------------------------------------------------

function requireActor(actor: RiskActor | null | undefined): RiskActor {
  if (!actor?.userId?.trim()) {
    throw new RiskAgentError("RISK_AGENT_FORBIDDEN", "Authentication is required");
  }
  return { userId: actor.userId, role: actor.role ?? null };
}

function authorize(actor: RiskActor | null | undefined, permission: SafetyPermission): RiskActor {
  const resolved = requireActor(actor);
  if (!hasSafetyPermission(resolved.role, permission)) {
    throw new RiskAgentError(
      "RISK_AGENT_FORBIDDEN",
      "The operation is not permitted for this role",
      { meta: { permission } },
    );
  }
  return resolved;
}

function requireAdminRole(actor: RiskActor): void {
  if (actor.role !== "admin" && actor.role !== "superAdmin") {
    throw new RiskAgentError("RISK_AGENT_FORBIDDEN", "Tier 3 sweeps require an admin role");
  }
}

function requireText(value: string | null | undefined, field: string): string {
  const text = value?.trim() ?? "";
  if (text === "") throw new RangeError(`Risk control ${field} must be a non-empty string`);
  return text;
}

function pageLimit(limit: number | undefined, fallback: number): number {
  if (limit === undefined) return fallback;
  if (!Number.isFinite(limit) || limit <= 0) {
    throw new RangeError("Risk control limit must be a positive number");
  }
  return Math.min(Math.floor(limit), MAX_PAGE_LIMIT);
}

function safeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, 500);
}

function isAdminRole(role: string | null | undefined): boolean {
  return role === "admin" || role === "superAdmin";
}

/** Numeric rank of a Better Auth role for the registry approval floor. */
function roleRank(role: string | null | undefined): number {
  if (role === "superAdmin") return APPROVER_ROLE_RANK.superAdmin;
  if (role === "admin") return APPROVER_ROLE_RANK.admin;
  if (role === "analyst") return APPROVER_ROLE_RANK.analyst;
  return 0;
}

function approverRoleOf(actor: RiskActor): RiskApproverRole {
  if (actor.role === "analyst" || actor.role === "admin" || actor.role === "superAdmin") {
    return actor.role;
  }
  throw new RiskAgentError("RISK_AGENT_FORBIDDEN", "The actor has no approval role");
}

function isoInstant(value: Date | string, field: string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Risk control ${field} must be a valid instant`);
  }
  return date.toISOString();
}

function normalizeScope(scope: Record<string, unknown>): Record<string, unknown> {
  if (typeof scope !== "object" || scope === null || Array.isArray(scope)) {
    throw new RangeError("Risk control scope must be an object");
  }
  return scope;
}

function scopeHashOf(scope: Record<string, unknown>): string {
  return sha256Hex(canonicalJson(scope)).slice(0, 16);
}

/** Parse canonical JSON back into a record so every hasher sees sorted keys. */
function canonicalRecord(value: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(canonicalJson(value)) as Record<string, unknown>;
}

/**
 * Bytes the approval binds to: the target type/id and the canonical payload.
 * Hashing only the payload would let a changed target execute under an old
 * approval (plan §11.1 "stale approval").
 */
function approvalEnvelope(action: {
  targetType: RiskTargetType;
  targetId: string;
  payload: Record<string, unknown>;
}): Record<string, unknown> {
  return canonicalRecord({
    targetType: action.targetType,
    targetId: action.targetId,
    payload: action.payload,
  });
}

function nonNegativeInteger(value: number | undefined, field: string): number {
  if (value === undefined) return 0;
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`Risk control ${field} must be a non-negative integer`);
  }
  return value;
}

function requireRecord(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new RangeError(`Risk control ${field} must be an object`);
  }
  return value as Record<string, unknown>;
}

/** Correlation ids shared by every event emitted for a run. */
function runSubject(run: RiskAgentRunRecord): { queueId: string | null; caseId: string | null } {
  return {
    queueId: run.subjectType === "queue" ? run.subjectId : null,
    caseId: run.subjectType === "case" ? run.subjectId : null,
  };
}

function sanitizeStatePatch(patch: RiskControlStatePatch): RiskControlStatePatch {
  const allowed = [
    "agentsEnabled",
    "tier2Enabled",
    "tier3Enabled",
    "actionsEnabled",
    "autoDispatchEnabled",
    "maxConcurrentRuns",
    "maxRunsPerHour",
    "dailyBudgetMinor",
    "spentTodayMinor",
  ] as const satisfies readonly (keyof RiskControlStatePatch)[];
  const source = patch as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of allowed) {
    const value = source[key];
    if (value === undefined) continue;
    if (
      (key === "agentsEnabled" ||
        key === "tier2Enabled" ||
        key === "tier3Enabled" ||
        key === "actionsEnabled" ||
        key === "autoDispatchEnabled") &&
      typeof value !== "boolean"
    ) {
      throw new RangeError(`Risk control ${key} must be a boolean`);
    }
    if (
      (key === "maxConcurrentRuns" ||
        key === "maxRunsPerHour" ||
        key === "dailyBudgetMinor" ||
        key === "spentTodayMinor") &&
      (!Number.isInteger(value) || (value as number) < 0)
    ) {
      throw new RangeError(`Risk control ${key} must be a non-negative integer`);
    }
    out[key] = value;
  }
  return out as RiskControlStatePatch;
}

function defaultMessageForRun(run: RiskAgentRunRecord): string {
  const subject =
    run.subjectType && run.subjectId
      ? `${run.subjectType} ${run.subjectId}`
      : "the requested scope";
  if (run.tier === "tier2") {
    return `Investigate ${subject}. Read the evidence, cite layer ids, and propose only allowlisted actions. Never execute.`;
  }
  return `Sweep ${subject}. Work at aggregate level, find clusters and SLA risks, and propose only allowlisted actions. Never execute.`;
}

// --- Service -------------------------------------------------------------

/**
 * Build the control-plane service. Adapters supply the durable store, the
 * harness dispatcher, the action executor and (optionally) the feed sink.
 */
export function createRiskControlService(dependencies: RiskControlServiceDependencies) {
  const { store, dispatcher, executor } = dependencies;
  const clock: RiskControlClock = dependencies.clock ?? { now: () => new Date() };
  const ids: RiskControlIds = dependencies.ids ?? { id: () => crypto.randomUUID() };
  const events = dependencies.events ?? null;
  const promptVersion = dependencies.promptVersion ?? DEFAULT_PROMPT_VERSION;
  const hashPayload = dependencies.hashPayload ?? ((payload) => sha256Hex(canonicalJson(payload)));
  const messageForRun = dependencies.messageForRun ?? defaultMessageForRun;
  const maxDispatchAttempts = dependencies.maxDispatchAttempts ?? DEFAULT_MAX_DISPATCH_ATTEMPTS;

  /** Target-bound approval hash shared by propose, approve and execute. */
  function approvalHash(action: {
    targetType: RiskTargetType;
    targetId: string;
    payload: Record<string, unknown>;
  }): string {
    return hashPayload(approvalEnvelope(action));
  }

  function budgetFor(tier: RiskAgentTier): RiskAgentBudget {
    const override = dependencies.budgets?.[tier];
    return { ...(override ?? DEFAULT_TIER_BUDGETS[tier]) };
  }

  /** Append the event to the store, then let an optional sink observe it. */
  async function emit(event: RiskControlEventInput): Promise<RiskControlEventRecord> {
    const stored = await store.appendEvent({
      ...event,
      id: ids.id(),
      createdAt: clock.now(),
    });
    if (events) await events.record(stored);
    return stored;
  }

  function userActor(actor: RiskActor): { actorType: "user"; actorId: string } {
    return { actorType: "user", actorId: actor.userId };
  }

  async function enqueue(row: {
    topic: RiskAgentOutboxRecord["topic"];
    aggregateType: string;
    aggregateId: string;
    payload: Record<string, unknown>;
    idempotencyKey: string;
    at: Date;
  }): Promise<void> {
    await store.enqueueOutbox({
      id: ids.id(),
      topic: row.topic,
      aggregateType: row.aggregateType,
      aggregateId: row.aggregateId,
      payload: row.payload,
      idempotencyKey: row.idempotencyKey,
      status: "pending",
      availableAt: row.at,
      attempts: 0,
      lastError: null,
      createdAt: row.at,
      processedAt: null,
    });
  }

  async function enqueueDispatch(run: RiskAgentRunRecord, at: Date): Promise<void> {
    await enqueue({
      topic: "agent.dispatch",
      aggregateType: "run",
      aggregateId: run.id,
      payload: { runId: run.id, address: run.address, tier: run.tier },
      idempotencyKey: `agent.dispatch:${run.id}`,
      at,
    });
  }

  async function enqueueCancel(run: RiskAgentRunRecord, at: Date, reason: string): Promise<void> {
    await enqueue({
      topic: "agent.cancel",
      aggregateType: "run",
      aggregateId: run.id,
      payload: { runId: run.id, address: run.address, reason },
      idempotencyKey: `agent.cancel:${run.id}`,
      at,
    });
  }

  function newRun(input: {
    actor: RiskActor;
    tier: RiskAgentTier;
    trigger: RiskAgentRunRecord["trigger"];
    address: string;
    subjectType: RiskAgentRunRecord["subjectType"];
    subjectId: string | null;
    scope: Record<string, unknown>;
    idempotencyKey: string;
    at: Date;
  }): RiskAgentRunRecord {
    return {
      id: ids.id(),
      tier: input.tier,
      trigger: input.trigger,
      address: input.address,
      harnessSessionId: null,
      status: "queued",
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      scope: input.scope,
      inputHash: input.address,
      idempotencyKey: input.idempotencyKey,
      model: dependencies.model ?? null,
      promptVersion,
      policyVersion: dependencies.policyVersion ?? null,
      budget: budgetFor(input.tier),
      usage: zeroUsage(),
      outcome: null,
      error: null,
      createdByType: "user",
      createdById: input.actor.userId,
      attempts: 0,
      leaseUntil: null,
      startedAt: null,
      completedAt: null,
      cancelledAt: null,
      cancelledBy: null,
      createdAt: input.at,
      updatedAt: input.at,
    };
  }

  async function requireRun(runId: string): Promise<RiskAgentRunRecord> {
    const run = await store.getRun(runId);
    if (!run) {
      throw new RiskAgentError("RISK_AGENT_RUN_NOT_FOUND", "Risk agent run not found", {
        meta: { runId },
      });
    }
    return run;
  }

  async function requireAction(actionId: string): Promise<RiskAgentActionRecord> {
    const action = await store.getAction(actionId);
    if (!action) {
      throw new RiskAgentError("RISK_ACTION_NOT_ALLOWED", "Risk action not found", {
        meta: { actionId },
      });
    }
    return action;
  }

  // --- Reads -------------------------------------------------------------

  async function getState(input: { actor: RiskActor }): Promise<RiskControlState> {
    authorize(input.actor, "agent:read");
    return store.getState();
  }

  async function listEvents(input: ListEventsInput): Promise<readonly RiskControlEventRecord[]> {
    authorize(input.actor, "agent:read");
    const after = input.after ?? 0;
    if (!Number.isInteger(after) || after < 0) {
      throw new RangeError("Risk control event cursor must be a non-negative integer");
    }
    return store.listEvents(after, pageLimit(input.limit, DEFAULT_PAGE_LIMIT));
  }

  async function listRuns(input: ListRunsInput): Promise<readonly RiskAgentRunRecord[]> {
    authorize(input.actor, "agent:read");
    return store.listRuns({
      tier: input.tier,
      statuses: input.status ? [input.status] : undefined,
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      limit: pageLimit(input.limit, DEFAULT_PAGE_LIMIT),
    });
  }

  async function getRun(input: GetRunInput): Promise<RunDetail> {
    authorize(input.actor, "agent:read");
    const run = await requireRun(input.runId);
    const [steps, actions] = await Promise.all([
      store.listSteps(run.id),
      store.listActions({ runId: run.id, limit: MAX_PAGE_LIMIT }),
    ]);
    return { run, steps, actions };
  }

  async function listApprovals(
    input: ListApprovalsInput,
  ): Promise<readonly RiskAgentActionRecord[]> {
    authorize(input.actor, "agent:read");
    return store.listApprovals({
      statuses: input.status ? [input.status] : ["proposed", "approved"],
      limit: pageLimit(input.limit, DEFAULT_APPROVAL_LIMIT),
      now: clock.now(),
    });
  }

  async function listNextActions(
    input: ListNextActionsInput,
  ): Promise<readonly RiskNextActionItem[]> {
    authorize(input.actor, "agent:read");
    return store.listNextActions({
      now: clock.now(),
      limit: pageLimit(input.limit, NEXT_ACTION_LIMIT),
    });
  }

  // --- Control state and feed -------------------------------------------

  async function updateState(input: UpdateControlStateInput): Promise<RiskControlState> {
    const actor = authorize(input.actor, "control:kill-switch");
    const reason = requireText(input.reason, "reason");
    if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 0) {
      throw new RangeError("Risk control expectedVersion must be a non-negative integer");
    }
    const patch = sanitizeStatePatch(input.patch);
    if (Object.keys(patch).length === 0) {
      throw new RangeError("Risk control state update requires at least one changed field");
    }
    const at = clock.now();
    const updated = await store.updateState({
      patch,
      expectedVersion: input.expectedVersion,
      updatedBy: actor.userId,
      updatedAt: at,
      reason,
    });
    if (!updated) {
      const current = await store.getState();
      throw new RiskAgentError(
        "RISK_ACTION_STALE",
        "Control state changed since it was read; reload and retry",
        { meta: { expectedVersion: input.expectedVersion, actualVersion: current.version } },
      );
    }
    const changed = Object.keys(patch);
    await emit({
      eventType: "control.state.updated",
      severity: "warning",
      ...userActor(actor),
      title: "Risk controls updated",
      summary: `Control state v${updated.version}: ${changed.join(", ")}.`,
      payload: { version: updated.version, changed, reason },
    });
    return updated;
  }

  async function recordEvent(input: RecordControlEventInput): Promise<RiskControlEventRecord> {
    const actor = authorize(input.actor, "agent:run");
    return emit({
      eventType: requireText(input.eventType, "eventType"),
      severity: input.severity ?? "info",
      ...userActor(actor),
      runId: input.runId ?? null,
      actionId: input.actionId ?? null,
      queueId: input.queueId ?? null,
      caseId: input.caseId ?? null,
      title: requireText(input.title, "title"),
      summary: requireText(input.summary, "summary"),
      payload: input.payload ?? {},
      href: input.href ?? null,
    });
  }

  // --- Runs --------------------------------------------------------------

  async function cancelRun(input: CancelRunInput): Promise<RiskAgentRunRecord> {
    const actor = authorize(input.actor, "agent:control");
    const reason = requireText(input.reason, "reason");
    const run = await requireRun(input.runId);

    if (run.status === "cancelled") {
      // Idempotent: the unique outbox key makes the re-enqueue a no-op.
      await enqueueCancel(run, clock.now(), reason);
      return run;
    }
    if (!isActiveRunStatus(run.status)) {
      throw new RiskAgentError("RISK_ACTION_STALE", `Run is already ${run.status}`, {
        meta: { runId: run.id, status: run.status },
      });
    }
    assertRunTransition(run.status, "cancelled");

    const at = clock.now();
    const updated = await store.updateRun({
      id: run.id,
      expectedStatus: run.status,
      patch: {
        status: "cancelled",
        cancelledAt: at,
        cancelledBy: actor.userId,
        error: `CANCELLED: ${reason}`.slice(0, 500),
        updatedAt: at,
      },
    });
    if (!updated) {
      const current = await requireRun(run.id);
      if (current.status === "cancelled") return current;
      throw new RiskAgentError("RISK_ACTION_STALE", "Run changed while it was cancelled", {
        meta: { runId: run.id, status: current.status },
      });
    }
    await enqueueCancel(updated, at, reason);
    await emit({
      eventType: "agent.run.cancelled",
      severity: "warning",
      ...userActor(actor),
      runId: updated.id,
      queueId: updated.subjectType === "queue" ? updated.subjectId : null,
      caseId: updated.subjectType === "case" ? updated.subjectId : null,
      title: "Risk agent run cancelled",
      summary: `Run ${updated.id} cancelled: ${reason}`,
      payload: { runId: updated.id, tier: updated.tier, reason },
    });
    return updated;
  }

  async function requestTier2(input: RequestTier2Input): Promise<RiskAgentRunRecord> {
    const actor = authorize(input.actor, "agent:run");
    const queueId = requireText(input.queueId, "queueId");
    const state = await store.getState();
    if (!state.agentsEnabled || !state.tier2Enabled) {
      throw new RiskAgentError("RISK_AGENT_DISABLED", "Tier 2 agents are disabled", {
        meta: { agentsEnabled: state.agentsEnabled, tier2Enabled: state.tier2Enabled },
      });
    }
    if (input.caseStatus === "closed") {
      throw new RiskAgentError("RISK_ACTION_NOT_ALLOWED", "A closed case cannot be investigated", {
        meta: { queueId },
      });
    }

    const caseKey = input.caseKey?.trim() ? input.caseKey.trim() : null;
    const address = caseKey
      ? tier2Address({
          caseKey,
          caseVersion: requireText(input.caseVersion, "caseVersion"),
        })
      : tier2QueueAddress({
          queueId,
          queueVersion: requireText(input.queueVersion, "queueVersion"),
        });

    const existing = await store.findActiveRunByAddress(address);
    if (existing) return existing;

    const at = clock.now();
    const run = newRun({
      actor,
      tier: "tier2",
      trigger: "manual",
      address,
      subjectType: caseKey ? "case" : "queue",
      subjectId: caseKey ?? queueId,
      scope: {
        queueId,
        caseKey,
        caseVersion: input.caseVersion ?? null,
        queueVersion: input.queueVersion ?? null,
        reason: input.reason ?? null,
      },
      idempotencyKey: `tier2:${address}`,
      at,
    });
    const created = await store.createRun(run);
    if (!created.created) return created.run;

    await enqueueDispatch(created.run, at);
    await emit({
      eventType: "agent.run.requested",
      severity: "info",
      ...userActor(actor),
      runId: created.run.id,
      queueId,
      caseId: caseKey,
      title: "Tier 2 investigation requested",
      summary: `Run ${created.run.id} queued for ${caseKey ?? `queue ${queueId}`}.`,
      payload: {
        runId: created.run.id,
        tier: "tier2",
        address,
        reason: input.reason ?? null,
      },
    });
    return created.run;
  }

  async function startTier3Sweep(input: StartTier3SweepInput): Promise<RiskAgentRunRecord> {
    const actor = authorize(input.actor, "agent:run");
    requireAdminRole(actor);
    const state = await store.getState();
    if (!state.agentsEnabled || !state.tier3Enabled) {
      throw new RiskAgentError("RISK_AGENT_DISABLED", "Tier 3 agents are disabled", {
        meta: { agentsEnabled: state.agentsEnabled, tier3Enabled: state.tier3Enabled },
      });
    }
    const scope = normalizeScope(input.scope);
    const windowStart = isoInstant(input.windowStart, "windowStart");
    const windowEnd = isoInstant(input.windowEnd, "windowEnd");
    if (new Date(windowStart).getTime() >= new Date(windowEnd).getTime()) {
      throw new RangeError("Risk control windowStart must be before windowEnd");
    }
    const scopeHash = scopeHashOf(scope);
    const address = tier3Address({ scopeHash, windowStart, windowEnd });

    const existing = await store.findActiveRunByAddress(address);
    if (existing) return existing;

    const at = clock.now();
    const run = newRun({
      actor,
      tier: "tier3",
      trigger: "manual",
      address,
      subjectType: "portfolio",
      subjectId: scopeHash,
      scope: { filters: scope, windowStart, windowEnd, reason: input.reason ?? null },
      idempotencyKey: `tier3:${address}`,
      at,
    });
    const created = await store.createRun(run);
    if (!created.created) return created.run;

    await enqueueDispatch(created.run, at);
    await emit({
      eventType: "agent.sweep.requested",
      severity: "info",
      ...userActor(actor),
      runId: created.run.id,
      title: "Tier 3 sweep requested",
      summary: `Sweep ${scopeHash} queued for ${windowStart}..${windowEnd}.`,
      payload: { runId: created.run.id, tier: "tier3", scopeHash, windowStart, windowEnd },
    });
    return created.run;
  }

  // --- Actions -----------------------------------------------------------

  async function approveAction(input: ActionDecisionInput): Promise<RiskAgentActionRecord> {
    const actor = authorize(input.actor, "action:approve");
    const role = approverRoleOf(actor);
    const action = await requireAction(input.actionId);
    const now = clock.now();

    if (action.status === "executed" || action.status === "executing") {
      throw new RiskAgentError("RISK_ACTION_ALREADY_EXECUTED", "The action was already executed", {
        meta: { actionId: action.id, status: action.status },
      });
    }
    if (action.status === "approved") {
      throw new RiskAgentError("RISK_ACTION_NOT_ALLOWED", "The action is already approved", {
        meta: { actionId: action.id },
      });
    }
    if (action.status !== "proposed") {
      throw new RiskAgentError(
        "RISK_ACTION_NOT_ALLOWED",
        `A ${action.status} action cannot be approved`,
        { meta: { actionId: action.id, status: action.status } },
      );
    }
    if (action.expiresAt.getTime() <= now.getTime()) {
      throw new RiskAgentError("RISK_APPROVAL_EXPIRED", "The approval window has expired", {
        meta: { actionId: action.id, expiresAt: action.expiresAt.toISOString() },
      });
    }

    // Plan §9.5: a cancelled or terminal run can no longer drive actions.
    if (action.runId) {
      const run = await store.getRun(action.runId);
      if (!run) {
        throw new RiskAgentError("RISK_ACTION_STALE", "The action run no longer exists", {
          meta: { actionId: action.id, runId: action.runId },
        });
      }
      if (run.status === "cancelled") {
        throw new RiskAgentError(
          "RISK_AGENT_RUN_CANCELLED",
          "Actions from a cancelled run cannot be approved",
          { meta: { actionId: action.id, runId: run.id } },
        );
      }
      if (!isActiveRunStatus(run.status)) {
        throw new RiskAgentError(
          "RISK_ACTION_STALE",
          `Actions from a ${run.status} run cannot be approved`,
          { meta: { actionId: action.id, runId: run.id, status: run.status } },
        );
      }
    }

    const definition = RISK_ACTION_DEFINITIONS[action.actionType];
    if (!definition) {
      throw new RiskAgentError("RISK_ACTION_NOT_ALLOWED", "Unknown action type", {
        meta: { actionId: action.id, actionType: action.actionType },
      });
    }
    if (definition.riskLevel !== action.riskLevel) {
      throw new RiskAgentError("RISK_ACTION_STALE", "The action risk level changed", {
        meta: { actionId: action.id },
      });
    }
    if (approvalHash(action) !== action.payloadHash) {
      throw new RiskAgentError(
        "RISK_ACTION_STALE",
        "The action target or payload changed since proposal",
        { meta: { actionId: action.id } },
      );
    }
    if (action.approvals.some((approver) => approver.userId === actor.userId)) {
      throw new RiskAgentError("RISK_APPROVAL_FOUR_EYES", "The same human cannot be a second eye", {
        meta: { actionId: action.id },
      });
    }

    const reason = input.reason?.trim() ?? "";
    if (action.riskLevel !== "low" && reason === "") {
      throw new RiskAgentError("RISK_APPROVAL_REQUIRED", "A reason is required for this approval", {
        meta: { actionId: action.id, riskLevel: action.riskLevel },
      });
    }

    const otherApprovers = action.approvals;
    // The risk matrix is the baseline; the registry can demand four eyes even
    // for a low-risk definition (pause_mandate).
    const fourEyesPending =
      requiresFourEyes({
        riskLevel: action.riskLevel,
        proposerType: action.proposerType,
        proposerId: action.proposerId,
        approverId: actor.userId,
        approverRole: role,
        otherApprovers,
      }) ||
      (definition.approval.fourEyes &&
        !action.approvals.some(
          (approver) => approver.userId !== actor.userId && approver.userId !== action.proposerId,
        ));

    if (fourEyesPending) {
      const proposerConflict =
        action.proposerType === "human" && action.proposerId === actor.userId;
      const roleInvalid =
        (action.riskLevel === "high" || action.riskLevel === "critical") &&
        !isAdminRole(actor.role);
      if (proposerConflict || roleInvalid) {
        throw new RiskAgentError(
          "RISK_APPROVAL_FOUR_EYES",
          proposerConflict
            ? "The proposer cannot approve their own action"
            : "This risk level requires an admin or superAdmin approver",
          { meta: { actionId: action.id, riskLevel: action.riskLevel } },
        );
      }
    }

    // Plan §11.2: the permission matrix is a ceiling, not a grant. The action
    // registry may require a stronger permission than `action:approve`.
    if (!hasSafetyPermission(actor.role, definition.requiredPermission)) {
      throw new RiskAgentError(
        "RISK_AGENT_FORBIDDEN",
        "The action registry does not grant this approver permission",
        { meta: { actionId: action.id, permission: definition.requiredPermission } },
      );
    }

    if (fourEyesPending) {
      // A valid partial eye: keep the action proposed until a second human
      // (or the missing role of a critical pair) completes the requirement.
      const approvals: RiskApprover[] = [...action.approvals, { userId: actor.userId, role }];
      const updated = await store.updateAction({
        id: action.id,
        expectedStatuses: ["proposed"],
        patch: {
          approvals,
          approvalReason: reason || null,
          updatedAt: now,
        },
      });
      if (!updated) {
        throw new RiskAgentError("RISK_ACTION_STALE", "The action changed while approving", {
          meta: { actionId: action.id },
        });
      }
      await emit({
        eventType: "agent.action.approval.pending",
        severity: "info",
        ...userActor(actor),
        runId: action.runId,
        actionId: action.id,
        title: "Risk action awaits a second approval",
        summary: `${action.actionType} needs another human (${action.riskLevel}).`,
        payload: {
          actionId: action.id,
          actionType: action.actionType,
          riskLevel: action.riskLevel,
          approverId: actor.userId,
          approverRole: role,
        },
      });
      return updated;
    }

    const approvals: RiskApprover[] = [...action.approvals, { userId: actor.userId, role }];
    // The collected eyes must include the registry's required role.
    if (
      !approvals.some(
        (approver) => roleRank(approver.role) >= APPROVER_ROLE_RANK[definition.approval.role],
      )
    ) {
      throw new RiskAgentError(
        "RISK_AGENT_FORBIDDEN",
        `This action requires a ${definition.approval.role} approval`,
        { meta: { actionId: action.id, requiredRole: definition.approval.role } },
      );
    }
    const updated = await store.updateAction({
      id: action.id,
      expectedStatuses: ["proposed"],
      patch: {
        status: "approved",
        approvals,
        approvedBy: actor.userId,
        approvedAt: now,
        approvalReason: reason || null,
        updatedAt: now,
      },
    });
    if (!updated) {
      throw new RiskAgentError("RISK_ACTION_STALE", "The action changed while approving", {
        meta: { actionId: action.id },
      });
    }
    await emit({
      eventType: "agent.action.approved",
      severity: action.riskLevel === "low" ? "info" : "warning",
      ...userActor(actor),
      runId: action.runId,
      actionId: action.id,
      title: "Risk action approved",
      summary: `${action.actionType} approved (${action.riskLevel}).`,
      payload: {
        actionId: action.id,
        actionType: action.actionType,
        riskLevel: action.riskLevel,
        approverId: actor.userId,
        approverRole: role,
        fourEyes: action.riskLevel !== "low" || definition.approval.fourEyes,
      },
    });
    return updated;
  }

  async function denyAction(input: ActionDecisionInput): Promise<RiskAgentActionRecord> {
    const actor = authorize(input.actor, "action:approve");
    const reason = requireText(input.reason, "reason");
    const action = await requireAction(input.actionId);
    if (action.status === "denied") return action;
    if (action.status === "executed" || action.status === "executing") {
      throw new RiskAgentError("RISK_ACTION_ALREADY_EXECUTED", "The action was already executed", {
        meta: { actionId: action.id, status: action.status },
      });
    }
    if (action.status !== "proposed" && action.status !== "approved") {
      throw new RiskAgentError(
        "RISK_ACTION_NOT_ALLOWED",
        `A ${action.status} action cannot be denied`,
        { meta: { actionId: action.id, status: action.status } },
      );
    }
    const now = clock.now();
    const updated = await store.updateAction({
      id: action.id,
      expectedStatuses: [action.status],
      patch: {
        status: "denied",
        deniedBy: actor.userId,
        deniedAt: now,
        // There is no denial-reason column; the receipt projection keeps it
        // alongside the audited event payload.
        result: { ...action.result, denialReason: reason },
        updatedAt: now,
      },
    });
    if (!updated) {
      throw new RiskAgentError("RISK_ACTION_STALE", "The action changed while denying", {
        meta: { actionId: action.id },
      });
    }
    await emit({
      eventType: "agent.action.denied",
      severity: "warning",
      ...userActor(actor),
      runId: action.runId,
      actionId: action.id,
      title: "Risk action denied",
      summary: `${action.actionType} denied: ${reason}`,
      payload: { actionId: action.id, actionType: action.actionType, reason },
    });
    return updated;
  }

  async function revokeAction(input: ActionDecisionInput): Promise<RiskAgentActionRecord> {
    const actor = authorize(input.actor, "action:revoke");
    const reason = requireText(input.reason, "reason");
    const action = await requireAction(input.actionId);
    const role = approverRoleOf(actor);

    if (action.status === "revoked") return action;
    if (action.status === "executed" && action.reversibility === "irreversible") {
      throw new RiskAgentError(
        "RISK_ACTION_NOT_REVERSIBLE",
        "This action is irreversible; create a follow-up instead",
        { meta: { actionId: action.id, actionType: action.actionType } },
      );
    }
    if (!canRevokeAction({ status: action.status, reversibility: action.reversibility })) {
      throw new RiskAgentError("RISK_ACTION_NOT_ALLOWED", "The action cannot be revoked", {
        meta: { actionId: action.id, status: action.status },
      });
    }
    if (action.status !== "executed") {
      throw new RiskAgentError(
        "RISK_ACTION_NOT_ALLOWED",
        "Only an executed action can be revoked by this method",
        { meta: { actionId: action.id, status: action.status } },
      );
    }

    // Plan §4.2/§11.2: analysts hold `action:revoke` but only up to medium;
    // the role is re-derived from the actor, never from a stored approval.
    if (RISK_LEVEL_RANK[action.riskLevel] > REVOKE_RISK_CEILING[role]) {
      throw new RiskAgentError(
        "RISK_AGENT_FORBIDDEN",
        `A ${role} may not revoke a ${action.riskLevel}-risk action`,
        { meta: { actionId: action.id, riskLevel: action.riskLevel, role } },
      );
    }

    const now = clock.now();
    const executionActor: RiskExecutionActor = {
      actorType: "user",
      actorId: actor.userId,
      role: actor.role,
    };
    const { receipt } = await executor.revoke(action, executionActor, reason);
    const compensationActionId =
      typeof receipt.compensationActionId === "string" ? receipt.compensationActionId : null;
    const updated = await store.updateAction({
      id: action.id,
      expectedStatuses: ["executed"],
      patch: {
        status: "revoked",
        revokedAt: now,
        revokedBy: actor.userId,
        revokeReason: reason,
        compensationActionId,
        // Keep the approval evidence: the receipt is merged, never replacing
        // approvals/proposer metadata.
        result: { ...action.result, ...receipt },
        updatedAt: now,
      },
    });
    if (!updated) {
      throw new RiskAgentError("RISK_ACTION_STALE", "The action changed while revoking", {
        meta: { actionId: action.id },
      });
    }
    await emit({
      eventType: "agent.action.revoked",
      severity: "warning",
      ...userActor(actor),
      runId: action.runId,
      actionId: action.id,
      title: "Risk action revoked",
      summary: `${action.actionType} revoked: ${reason}`,
      payload: {
        actionId: action.id,
        actionType: action.actionType,
        reason,
        compensationActionId,
      },
    });
    return updated;
  }

  // --- Agent lifecycle: steps, proposals, completion ---------------------

  /**
   * Plan §7.2/§9.5: reject a tool call once the run can no longer accept one.
   * A cancelled run is a distinct 409; other non-active states are stale.
   */
  function requireToolCallable(run: RiskAgentRunRecord): void {
    if (run.status === "cancelled") {
      throw new RiskAgentError("RISK_AGENT_RUN_CANCELLED", "Run is cancelled; tools are rejected", {
        meta: { runId: run.id },
      });
    }
    if (!TOOL_CALLABLE_RUN_STATUSES.includes(run.status)) {
      throw new RiskAgentError(
        "RISK_ACTION_STALE",
        `Run is ${run.status}; tool calls require running or waiting_approval`,
        { meta: { runId: run.id, status: run.status } },
      );
    }
  }

  /**
   * Append one model/tool step keyed by (runId, callId) and account its usage.
   *
   * Idempotent: a replayed call id returns the recorded step and never adds its
   * tokens/cost/elapsed twice. The kill switch is intentionally not checked
   * here: after a stop, the run must still be able to record what happened and
   * wind down. The redacted input/output are stored but never emitted.
   */
  async function recordStep(input: RecordStepInput): Promise<RiskAgentStepRecord> {
    const runId = requireText(input.runId, "runId");
    const callId = requireText(input.callId, "callId");
    const name = requireText(input.name, "name");
    if (!STEP_KINDS.includes(input.kind)) {
      throw new RangeError(`Risk control step kind is invalid: ${String(input.kind)}`);
    }
    if (!STEP_STATUSES.includes(input.status)) {
      throw new RangeError(`Risk control step status is invalid: ${String(input.status)}`);
    }
    const durationMs = nonNegativeInteger(input.durationMs, "durationMs");
    const tokenIn = nonNegativeInteger(input.tokenIn, "tokenIn");
    const tokenOut = nonNegativeInteger(input.tokenOut, "tokenOut");
    const costMinor = nonNegativeInteger(input.costMinor, "costMinor");

    const run = await requireRun(runId);
    const existingSteps = await store.listSteps(run.id);
    const existing = existingSteps.find((step) => step.callId === callId);
    if (existing) return existing;
    requireToolCallable(run);

    const at = clock.now();
    const seq = existingSteps.reduce((max, step) => Math.max(max, step.seq), 0) + 1;
    const step: RiskAgentStepRecord = {
      id: ids.id(),
      runId: run.id,
      seq,
      callId,
      kind: input.kind,
      name,
      input: input.input ?? {},
      output: input.output ?? {},
      status: input.status,
      durationMs,
      tokenIn,
      tokenOut,
      costMinor,
      error: input.error ?? null,
      traceId: input.traceId ?? null,
      createdAt: at,
    };
    const stored = await store.appendStep(step);
    if (stored.callId !== callId) {
      // A concurrent step took the sequence number; this call was not recorded.
      throw new RiskAgentError("RISK_ACTION_STALE", "Another step was recorded concurrently", {
        meta: { runId: run.id, callId, seq },
      });
    }
    // The store returned a prior row for the same call id: usage already counted.
    if (stored.id !== step.id) return stored;

    const usage: RiskAgentUsage = {
      steps: run.usage.steps + 1,
      toolCalls: run.usage.toolCalls + (input.kind === "tool" ? 1 : 0),
      tokens: run.usage.tokens + tokenIn + tokenOut,
      costMinor: run.usage.costMinor + costMinor,
      elapsedMs: run.usage.elapsedMs + durationMs,
    };
    const updated = await store.updateRun({
      id: run.id,
      expectedStatus: run.status,
      patch: { usage, updatedAt: at },
    });
    if (!updated) {
      throw new RiskAgentError("RISK_ACTION_STALE", "Run changed while the step was recorded", {
        meta: { runId: run.id, callId },
      });
    }
    await emit({
      eventType: "agent.step",
      severity: input.status === "ok" ? "info" : "warning",
      actorType: "agent",
      actorId: SYSTEM_AGENT_ACTOR,
      runId: run.id,
      ...runSubject(run),
      title: "Risk agent step recorded",
      summary: `${input.kind} step ${name} ${input.status} (${durationMs} ms).`,
      // Never the redacted input/output: counters and identifiers only.
      payload: {
        runId: run.id,
        stepId: stored.id,
        seq: stored.seq,
        kind: stored.kind,
        name: stored.name,
        status: stored.status,
        durationMs,
        tokenIn,
        tokenOut,
        costMinor,
        error: stored.error,
        traceId: stored.traceId,
      },
    });
    return stored;
  }

  /**
   * Record an agent proposal in `risk_agent_actions` with status `proposed`.
   *
   * The action idempotency key binds the run, action type, target and canonical
   * payload hash, so a replay returns the existing row with `created: false`.
   * The kill switch is checked here (unlike the wind-down methods): a disabled
   * control state blocks new proposals with `RISK_AGENT_DISABLED`.
   */
  async function proposeAction(input: ProposeActionInput): Promise<ProposeActionResult> {
    const run = await requireRun(requireText(input.runId, "runId"));
    requireToolCallable(run);

    const definition = RISK_ACTION_DEFINITIONS[input.actionType];
    if (!definition) {
      throw new RiskAgentError("RISK_ACTION_NOT_ALLOWED", "Unknown action type", {
        meta: { actionType: input.actionType },
      });
    }
    if (!definition.targetTypes.includes(input.targetType)) {
      throw new RiskAgentError(
        "RISK_ACTION_NOT_ALLOWED",
        "Target type is not valid for this action",
        {
          meta: { actionType: definition.type, targetType: input.targetType },
        },
      );
    }
    const targetId = requireText(input.targetId, "targetId");
    const rationale = requireText(input.rationale, "rationale");
    const payload = requireRecord(input.payload, "payload");

    const control = await store.getState();
    const switchedOff =
      !control.agentsEnabled ||
      (run.tier === "tier2" ? !control.tier2Enabled : !control.tier3Enabled) ||
      !control.actionsEnabled;
    if (switchedOff) {
      throw new RiskAgentError("RISK_AGENT_DISABLED", "Risk agents or actions are disabled", {
        meta: {
          agentsEnabled: control.agentsEnabled,
          tier2Enabled: control.tier2Enabled,
          tier3Enabled: control.tier3Enabled,
          actionsEnabled: control.actionsEnabled,
        },
      });
    }
    if (!canAgentProposeAction({ definition, tier: run.tier, control })) {
      throw new RiskAgentError("RISK_ACTION_NOT_ALLOWED", "The agent may not propose this action", {
        meta: {
          actionType: definition.type,
          riskLevel: definition.riskLevel,
          tier: run.tier,
        },
      });
    }

    const payloadHasher = dependencies.hashPayload;
    if (!payloadHasher) {
      throw new RiskAgentError(
        "RISK_ACTION_NOT_ALLOWED",
        "No payload hasher is configured for action proposals",
      );
    }
    // Canonical bytes: key order never changes the approval hash.
    const canonicalPayload = canonicalRecord(payload);
    const payloadHash = payloadHasher(
      approvalEnvelope({
        targetType: input.targetType,
        targetId,
        payload: canonicalPayload,
      }),
    );
    const idempotencyKey = sha256Hex(
      canonicalJson({
        runId: run.id,
        actionType: definition.type,
        targetType: input.targetType,
        targetId,
        payloadHash,
      }),
    );

    const at = clock.now();
    const action: RiskAgentActionRecord = {
      id: ids.id(),
      runId: run.id,
      stepId: null,
      actionType: definition.type,
      targetType: input.targetType,
      targetId,
      payload: canonicalPayload,
      payloadHash,
      riskLevel: definition.riskLevel,
      reversibility: definition.reversibility,
      status: "proposed",
      approvalRequired: true,
      approvals: [],
      approvedBy: null,
      approvedAt: null,
      deniedBy: null,
      deniedAt: null,
      approvalReason: null,
      executedAt: null,
      executedBy: null,
      revokedAt: null,
      revokedBy: null,
      revokeReason: null,
      compensationActionId: null,
      result: { rationale },
      error: null,
      idempotencyKey,
      expiresAt: new Date(at.getTime() + DEFAULT_ACTION_APPROVAL_TTL_MS),
      proposerType: "agent",
      proposerId: SYSTEM_AGENT_ACTOR,
      createdAt: at,
      updatedAt: at,
    };
    const created = await store.createAction(action);
    if (!created.created) return { action: created.action, created: false };

    await emit({
      eventType: "agent.action.proposed",
      severity: definition.riskLevel === "low" ? "info" : "warning",
      actorType: "agent",
      actorId: SYSTEM_AGENT_ACTOR,
      runId: run.id,
      actionId: created.action.id,
      ...runSubject(run),
      title: "Risk action proposed",
      summary: `${definition.type} proposed (${definition.riskLevel}); awaiting human approval.`,
      payload: {
        runId: run.id,
        actionId: created.action.id,
        actionType: definition.type,
        riskLevel: definition.riskLevel,
        targetType: created.action.targetType,
      },
    });
    return { action: created.action, created: true };
  }

  /**
   * Store the structured outcome and complete the run. Only a running or
   * waiting-approval run can complete; a completed run is idempotent for the
   * same outcome hash and a conflict otherwise. Full Zod validation of the
   * outcome belongs to the gateway, so only the minimal shape is enforced here.
   */
  async function completeRun(input: CompleteRunInput): Promise<RiskAgentRunRecord> {
    const run = await requireRun(requireText(input.runId, "runId"));
    const summary = requireText(input.summary, "summary");
    const rawOutcome = requireRecord(input.outcome, "outcome");
    const schemaVersion = rawOutcome.schemaVersion;
    if (!Number.isInteger(schemaVersion) || (schemaVersion as number) < 1) {
      throw new RangeError("Risk control outcome schemaVersion must be an integer >= 1");
    }
    if (rawOutcome.summary !== undefined && typeof rawOutcome.summary !== "string") {
      throw new RangeError("Risk control outcome summary must be a string");
    }
    const outcome: Record<string, unknown> = { ...rawOutcome, summary };
    const outcomeHash = sha256Hex(canonicalJson(outcome));

    if (run.status === "completed") {
      const storedHash = run.outcome ? sha256Hex(canonicalJson(run.outcome)) : null;
      if (storedHash === outcomeHash) return run;
      throw new RiskAgentError(
        "RISK_ACTION_STALE",
        "Run is already completed with a different outcome",
        { meta: { runId: run.id } },
      );
    }
    if (run.status === "cancelled") {
      throw new RiskAgentError("RISK_AGENT_RUN_CANCELLED", "Run is cancelled", {
        meta: { runId: run.id },
      });
    }
    if (!TOOL_CALLABLE_RUN_STATUSES.includes(run.status)) {
      throw new RiskAgentError("RISK_ACTION_STALE", `A ${run.status} run cannot complete`, {
        meta: { runId: run.id, status: run.status },
      });
    }

    const at = clock.now();
    const updated = await store.updateRun({
      id: run.id,
      expectedStatus: run.status,
      patch: {
        status: "completed",
        outcome,
        completedAt: at,
        leaseUntil: null,
        updatedAt: at,
      },
    });
    if (!updated) {
      const current = await requireRun(run.id);
      if (
        current.status === "completed" &&
        current.outcome &&
        sha256Hex(canonicalJson(current.outcome)) === outcomeHash
      ) {
        return current;
      }
      throw new RiskAgentError("RISK_ACTION_STALE", "Run changed while it was completed", {
        meta: { runId: run.id, status: current.status },
      });
    }
    await emit({
      eventType: "agent.run.completed",
      severity: "info",
      actorType: "agent",
      actorId: SYSTEM_AGENT_ACTOR,
      runId: updated.id,
      ...runSubject(updated),
      title: "Risk agent run completed",
      summary: `Run ${updated.id} completed: ${summary}`.slice(0, 500),
      payload: {
        runId: updated.id,
        tier: updated.tier,
        schemaVersion,
        outcomeHash,
      },
    });
    return updated;
  }

  /**
   * Mark a run failed and keep a safe error code/message. Allowed before or
   * during the run (plan §9.5) and idempotent when the run already failed with
   * the same code. The kill switch is not checked: a run must be able to fail
   * closed and record why.
   */
  async function failRun(input: FailRunInput): Promise<RiskAgentRunRecord> {
    const run = await requireRun(requireText(input.runId, "runId"));
    const code = requireText(input.code, "code");
    const message = requireText(input.message, "message");
    const errorText = `${code}: ${message}`.slice(0, 500);

    if (run.status === "failed") {
      const storedCode = run.error?.split(":", 1)[0] ?? null;
      if (storedCode === code) return run;
      throw new RiskAgentError("RISK_ACTION_STALE", "Run is already failed with a different code", {
        meta: { runId: run.id, code: storedCode },
      });
    }
    if (run.status === "cancelled") {
      throw new RiskAgentError("RISK_AGENT_RUN_CANCELLED", "Run is cancelled", {
        meta: { runId: run.id },
      });
    }
    if (!FAILABLE_RUN_STATUSES.includes(run.status)) {
      throw new RiskAgentError("RISK_ACTION_STALE", `A ${run.status} run cannot fail`, {
        meta: { runId: run.id, status: run.status },
      });
    }

    const at = clock.now();
    const updated = await store.updateRun({
      id: run.id,
      expectedStatus: run.status,
      patch: {
        status: "failed",
        error: errorText,
        completedAt: at,
        leaseUntil: null,
        updatedAt: at,
      },
    });
    if (!updated) {
      const current = await requireRun(run.id);
      if (current.status === "failed" && (current.error?.split(":", 1)[0] ?? null) === code) {
        return current;
      }
      throw new RiskAgentError("RISK_ACTION_STALE", "Run changed while it was failed", {
        meta: { runId: run.id, status: current.status },
      });
    }
    await emit({
      eventType: "agent.run.failed",
      severity: "warning",
      actorType: "agent",
      actorId: SYSTEM_AGENT_ACTOR,
      runId: updated.id,
      ...runSubject(updated),
      title: "Risk agent run failed",
      summary: `Run ${updated.id} failed: ${code}.`,
      payload: { runId: updated.id, tier: updated.tier, code },
    });
    return updated;
  }

  // --- Jobs: dispatch and execute ----------------------------------------

  async function dispatchPending(input: DispatchPendingInput = {}): Promise<DispatchPendingResult> {
    const limit = pageLimit(input.limit, DEFAULT_DISPATCH_BATCH);
    const now = clock.now();
    const claimed = await store.claimOutbox({ limit, now });
    const result: DispatchPendingResult = {
      claimed: claimed.length,
      dispatched: 0,
      cancelled: 0,
      skipped: 0,
      failed: 0,
    };

    for (const row of claimed) {
      if (row.topic === "agent.cancel") {
        const runId = typeof row.payload.runId === "string" ? row.payload.runId : row.aggregateId;
        const address =
          typeof row.payload.address === "string"
            ? row.payload.address
            : (await store.getRun(runId))?.address;
        if (!address) {
          await store.markOutbox({
            id: row.id,
            status: "dead",
            lastError: "RUN_NOT_FOUND",
            processedAt: now,
          });
          result.failed += 1;
          continue;
        }
        try {
          await dispatcher.cancel({ runId, address });
          await store.markOutbox({ id: row.id, status: "done", processedAt: now });
          result.cancelled += 1;
        } catch (error) {
          const dead = row.attempts >= maxDispatchAttempts;
          await store.markOutbox({
            id: row.id,
            status: dead ? "dead" : "pending",
            lastError: safeErrorMessage(error),
            availableAt: dead
              ? null
              : new Date(
                  now.getTime() +
                    Math.min(DISPATCH_BACKOFF_MS * row.attempts, MAX_DISPATCH_BACKOFF_MS),
                ),
          });
          result.failed += 1;
        }
        continue;
      }

      if (row.topic !== "agent.dispatch") {
        await store.markOutbox({
          id: row.id,
          status: "dead",
          lastError: "UNSUPPORTED_TOPIC",
          processedAt: now,
        });
        result.failed += 1;
        continue;
      }

      const runId = typeof row.payload.runId === "string" ? row.payload.runId : row.aggregateId;
      const run = await store.getRun(runId);
      if (!run) {
        await store.markOutbox({
          id: row.id,
          status: "dead",
          lastError: "RUN_NOT_FOUND",
          processedAt: now,
        });
        result.failed += 1;
        continue;
      }
      if (!isActiveRunStatus(run.status)) {
        await store.markOutbox({ id: row.id, status: "done", processedAt: now });
        result.skipped += 1;
        continue;
      }

      // Kill-switch check at the dispatcher: the row stays pending while a
      // switch is off so re-enabling resumes the queued run.
      const control = await store.getState();
      const tierEnabled = run.tier === "tier2" ? control.tier2Enabled : control.tier3Enabled;
      if (!control.agentsEnabled || !tierEnabled) {
        await store.markOutbox({
          id: row.id,
          status: "pending",
          lastError: "AGENTS_DISABLED",
          availableAt: new Date(now.getTime() + KILL_SWITCH_RETRY_MS),
        });
        await emit({
          eventType: "agent.run.blocked",
          severity: "warning",
          actorType: "system",
          actorId: SYSTEM_AGENT_ACTOR,
          runId: run.id,
          title: "Risk agent dispatch blocked",
          summary: `Run ${run.id} is waiting: ${!control.agentsEnabled ? "agents disabled" : `${run.tier} disabled`}.`,
          payload: { runId: run.id, tier: run.tier },
        });
        result.skipped += 1;
        continue;
      }
      if (control.dailyBudgetMinor > 0 && control.spentTodayMinor >= control.dailyBudgetMinor) {
        await store.markOutbox({
          id: row.id,
          status: "pending",
          lastError: "BUDGET_EXCEEDED",
          availableAt: new Date(now.getTime() + BUDGET_RETRY_MS),
        });
        result.skipped += 1;
        continue;
      }

      const claimedRun = await store.updateRun({
        id: run.id,
        expectedStatus: "queued",
        patch: {
          status: "dispatching",
          attempts: run.attempts + 1,
          leaseUntil: new Date(now.getTime() + DISPATCH_LEASE_MS),
          updatedAt: now,
        },
      });
      if (!claimedRun) {
        await store.markOutbox({ id: row.id, status: "done", processedAt: now });
        result.skipped += 1;
        continue;
      }

      try {
        const { sessionId } = await dispatcher.dispatch({
          runId: claimedRun.id,
          address: claimedRun.address,
          message: messageForRun(claimedRun),
          budget: claimedRun.budget,
        });
        await store.updateRun({
          id: claimedRun.id,
          expectedStatus: "dispatching",
          patch: {
            status: "running",
            harnessSessionId: sessionId,
            startedAt: now,
            leaseUntil: null,
            updatedAt: now,
          },
        });
        await store.markOutbox({ id: row.id, status: "done", processedAt: now });
        await emit({
          eventType: "agent.run.dispatched",
          severity: "info",
          actorType: "system",
          actorId: SYSTEM_AGENT_ACTOR,
          runId: claimedRun.id,
          title: "Risk agent dispatched",
          summary: `Run ${claimedRun.id} started in session ${sessionId}.`,
          payload: { runId: claimedRun.id, tier: claimedRun.tier, sessionId },
        });
        result.dispatched += 1;
      } catch (error) {
        const dead = row.attempts >= maxDispatchAttempts;
        await store.updateRun({
          id: claimedRun.id,
          expectedStatus: "dispatching",
          patch: dead
            ? {
                status: "failed",
                error: `DISPATCH_FAILED: ${safeErrorMessage(error)}`.slice(0, 500),
                completedAt: now,
                leaseUntil: null,
                updatedAt: now,
              }
            : { status: "queued", leaseUntil: null, updatedAt: now },
        });
        await store.markOutbox({
          id: row.id,
          status: dead ? "dead" : "pending",
          lastError: safeErrorMessage(error),
          availableAt: dead
            ? null
            : new Date(
                now.getTime() +
                  Math.min(DISPATCH_BACKOFF_MS * row.attempts, MAX_DISPATCH_BACKOFF_MS),
              ),
          processedAt: dead ? now : null,
        });
        await emit({
          eventType: dead ? "agent.run.failed" : "agent.run.dispatch_retry",
          severity: "warning",
          actorType: "system",
          actorId: SYSTEM_AGENT_ACTOR,
          runId: claimedRun.id,
          title: dead ? "Risk agent dispatch failed" : "Risk agent dispatch will retry",
          summary: `Run ${claimedRun.id}: ${safeErrorMessage(error)}`,
          payload: { runId: claimedRun.id, attempts: row.attempts },
        });
        result.failed += 1;
      }
    }

    return result;
  }

  async function executeApproved(input: ExecuteApprovedInput = {}): Promise<ExecuteApprovedResult> {
    const limit = pageLimit(input.limit, DEFAULT_EXECUTION_BATCH);
    const now = clock.now();
    const result: ExecuteApprovedResult = { claimed: 0, executed: 0, failed: 0, skipped: 0 };

    // Kill-switch check at the executor: approved actions stay approved and
    // execute once the switch is back on.
    const control = await store.getState();
    if (!control.actionsEnabled) return result;

    const approved = await store.listApprovals({
      statuses: ["approved"],
      limit,
      now,
    });

    for (const action of approved) {
      if (action.expiresAt.getTime() <= now.getTime()) {
        await store.updateAction({
          id: action.id,
          expectedStatuses: ["approved"],
          patch: { status: "expired", updatedAt: now },
        });
        await emit({
          eventType: "agent.action.expired",
          severity: "warning",
          actorType: "system",
          actorId: SYSTEM_EXECUTOR_ACTOR,
          runId: action.runId,
          actionId: action.id,
          title: "Risk action expired",
          summary: `${action.actionType} expired before execution.`,
          payload: { actionId: action.id },
        });
        result.skipped += 1;
        continue;
      }

      if (action.runId) {
        const run = await store.getRun(action.runId);
        if (!run) {
          await store.updateAction({
            id: action.id,
            expectedStatuses: ["approved"],
            patch: { status: "superseded", error: "RUN_NOT_FOUND", updatedAt: now },
          });
          result.skipped += 1;
          continue;
        }
        if (run.status === "cancelled" || run.status === "expired") {
          await store.updateAction({
            id: action.id,
            expectedStatuses: ["approved"],
            patch: {
              status: "superseded",
              error: run.status === "cancelled" ? "RUN_CANCELLED" : "RUN_EXPIRED",
              updatedAt: now,
            },
          });
          await emit({
            eventType: "agent.action.superseded",
            severity: "warning",
            actorType: "system",
            actorId: SYSTEM_EXECUTOR_ACTOR,
            runId: run.id,
            actionId: action.id,
            title: "Risk action superseded",
            summary: `${action.actionType} not executed: run is ${run.status}.`,
            payload: { actionId: action.id, runId: run.id, runStatus: run.status },
          });
          result.skipped += 1;
          continue;
        }
      }

      if (approvalHash(action) !== action.payloadHash) {
        await store.updateAction({
          id: action.id,
          expectedStatuses: ["approved"],
          patch: { status: "superseded", error: "PAYLOAD_CHANGED", updatedAt: now },
        });
        await emit({
          eventType: "agent.action.superseded",
          severity: "warning",
          actorType: "system",
          actorId: SYSTEM_EXECUTOR_ACTOR,
          runId: action.runId,
          actionId: action.id,
          title: "Risk action superseded",
          summary: `${action.actionType} not executed: target or payload changed after approval.`,
          payload: { actionId: action.id },
        });
        result.skipped += 1;
        continue;
      }

      // One-time claim: a second worker sees `executing`, never `approved`.
      const claimed = await store.updateAction({
        id: action.id,
        expectedStatuses: ["approved"],
        patch: {
          status: "executing",
          executedBy: SYSTEM_EXECUTOR_ACTOR,
          updatedAt: now,
        },
      });
      if (!claimed) {
        result.skipped += 1;
        continue;
      }
      result.claimed += 1;

      const executionActor: RiskExecutionActor = claimed.approvedBy
        ? { actorType: "user", actorId: claimed.approvedBy }
        : { actorType: "system", actorId: SYSTEM_EXECUTOR_ACTOR };
      try {
        const { receipt } = await executor.execute(claimed, executionActor);
        await store.updateAction({
          id: claimed.id,
          expectedStatuses: ["executing"],
          patch: {
            status: "executed",
            executedAt: now,
            // Merge so the approval eyes and proposer evidence survive.
            result: { ...claimed.result, ...receipt },
            updatedAt: now,
          },
        });
        await emit({
          eventType: "agent.action.executed",
          severity: "info",
          actorType: "system",
          actorId: SYSTEM_EXECUTOR_ACTOR,
          runId: claimed.runId,
          actionId: claimed.id,
          title: "Risk action executed",
          summary: `${claimed.actionType} executed on ${claimed.targetType}.`,
          payload: { actionId: claimed.id, actionType: claimed.actionType },
        });
        result.executed += 1;
      } catch (error) {
        await store.updateAction({
          id: claimed.id,
          expectedStatuses: ["executing"],
          patch: {
            status: "failed",
            error: safeErrorMessage(error),
            updatedAt: now,
          },
        });
        await emit({
          eventType: "agent.action.failed",
          severity: "warning",
          actorType: "system",
          actorId: SYSTEM_EXECUTOR_ACTOR,
          runId: claimed.runId,
          actionId: claimed.id,
          title: "Risk action failed",
          summary: `${claimed.actionType} failed: ${safeErrorMessage(error)}`,
          payload: { actionId: claimed.id, actionType: claimed.actionType },
        });
        result.failed += 1;
      }
    }

    return result;
  }

  return {
    getState,
    updateState,
    recordEvent,
    listEvents,
    listRuns,
    getRun,
    cancelRun,
    requestTier2,
    startTier3Sweep,
    listApprovals,
    approveAction,
    denyAction,
    revokeAction,
    recordStep,
    proposeAction,
    completeRun,
    failRun,
    listNextActions,
    dispatchPending,
    executeApproved,
  };
}

export type RiskControlService = ReturnType<typeof createRiskControlService>;
