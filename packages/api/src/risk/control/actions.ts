import { ORPCError } from "@orpc/server";
import { db } from "@repo/database";
import {
  createFraudService,
  getPersistedCase,
  hashIdentifier,
  isRiskError,
  maskIdentifier,
  type AnalystQueueItem,
  type FraudCaseRecord,
} from "@repo/services/risk";
import {
  isRiskAgentError,
  type RiskActionStatus,
  type RiskAgentActionRecord,
  type RiskAgentError,
  type RiskAgentRunRecord,
  type RiskAgentRunStatus,
  type RiskAgentStepRecord,
  type RiskAgentTier,
  type RiskCaseStatus,
  type RiskControlEventRecord,
  type RiskControlState,
  type RiskControlStatePatch,
  type RiskNextActionItem,
} from "@repo/services/risk/agents";
import { createRiskControlServiceForRequest } from "../../composition/risk-agents";
import { createServiceORPCError } from "../../utils/service-error";
import type { RiskTransportContext } from "../context";

// Transport layer of the Mission Control procedures. It maps the contract
// inputs to the framework-free control service and its durable records back to
// the wire DTOs. Policy (permission matrix, four-eyes, kill switches) stays in
// the service; this file only resolves the staff actor, translates typed errors
// and serializes dates.

/**
 * Plan §7.4: the service error vocabulary maps onto the contract error codes.
 * `RISK_ACTION_NOT_REVERSIBLE` is 422 and `RISK_AGENT_BUDGET_EXCEEDED` is 429.
 * A missing approval reason is invalid input, not a permission problem.
 */
const riskControlErrorCodeMap = {
  RISK_AGENT_DISABLED: "FORBIDDEN",
  RISK_AGENT_FORBIDDEN: "FORBIDDEN",
  RISK_AGENT_BUDGET_EXCEEDED: "TOO_MANY_REQUESTS",
  RISK_AGENT_RUN_NOT_FOUND: "NOT_FOUND",
  RISK_AGENT_RUN_CANCELLED: "CONFLICT",
  RISK_ACTION_NOT_ALLOWED: "FORBIDDEN",
  RISK_ACTION_STALE: "CONFLICT",
  RISK_ACTION_ALREADY_EXECUTED: "CONFLICT",
  RISK_ACTION_NOT_REVERSIBLE: "UNPROCESSABLE_CONTENT",
  RISK_APPROVAL_REQUIRED: "BAD_REQUEST",
  RISK_APPROVAL_FOUR_EYES: "FORBIDDEN",
  RISK_APPROVAL_EXPIRED: "CONFLICT",
} as const;

/** Fraud/queue errors raised while resolving the Tier 2 subject server-side. */
const fraudErrorCodeMap = {
  RISK_UNAUTHENTICATED: "UNAUTHORIZED",
  RISK_FORBIDDEN: "FORBIDDEN",
  RISK_BLOCKED: "FORBIDDEN",
  RISK_INVALID_INPUT: "BAD_REQUEST",
  RISK_OTP_INVALID: "BAD_REQUEST",
  RISK_RULE_NOT_FOUND: "NOT_FOUND",
  RISK_EVENT_NOT_FOUND: "NOT_FOUND",
  RISK_CHALLENGE_NOT_FOUND: "NOT_FOUND",
  RISK_ACCOUNT_NOT_FOUND: "NOT_FOUND",
  RISK_QUEUE_NOT_FOUND: "NOT_FOUND",
  RISK_CHALLENGE_EXPIRED: "CONFLICT",
  RISK_CHALLENGE_CONSUMED: "CONFLICT",
  RISK_CHALLENGE_LOCKED: "CONFLICT",
  RISK_QUEUE_CONFLICT: "CONFLICT",
  RISK_CONFLICT: "CONFLICT",
  RISK_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
} as const;

const FALLBACK_MESSAGE = "The risk control operation failed";
const NOT_FOUND_MESSAGE = "The resource was not found";
const CONFLICT_MESSAGE = "The request conflicts with current state";
const INVALID_INPUT_MESSAGE = "The request is invalid";

/**
 * `RISK_ACTION_NOT_ALLOWED` covers three different outcomes in the service:
 * a missing action, an illegal state transition and a genuine policy refusal.
 * The service has no finer error code, so the transport separates them by the
 * documented message/meta shape; everything else stays FORBIDDEN.
 */
function actionErrorOverride(error: RiskAgentError | null): "NOT_FOUND" | "CONFLICT" | null {
  if (!error || error.code !== "RISK_ACTION_NOT_ALLOWED") return null;
  const message = error.message.toLowerCase();
  if (message.includes("not found")) return "NOT_FOUND";
  const meta = error.meta ?? {};
  if (
    "status" in meta ||
    message.includes("already") ||
    message.includes("cannot be") ||
    message.includes("closed")
  ) {
    return "CONFLICT";
  }
  return null;
}

/**
 * Keep ORPC errors, turn service validation into BAD_REQUEST and only trust the
 * typed control-plane vocabulary for the rest; an unexpected adapter error must
 * not leak its message to the caller. RangeError text is service-internal and is
 * never forwarded verbatim.
 */
async function invokeRiskControl<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ORPCError) throw error;
    if (error instanceof RangeError) {
      throw new ORPCError("BAD_REQUEST", { message: INVALID_INPUT_MESSAGE, cause: error });
    }
    if (isRiskAgentError(error)) {
      const override = actionErrorOverride(error);
      if (override) {
        throw new ORPCError(override, {
          message: override === "NOT_FOUND" ? NOT_FOUND_MESSAGE : CONFLICT_MESSAGE,
          cause: error,
        });
      }
      return createServiceORPCError(error, {
        codeMap: riskControlErrorCodeMap,
        fallbackMessage: FALLBACK_MESSAGE,
      });
    }
    if (isRiskError(error)) {
      return createServiceORPCError(error, {
        codeMap: fraudErrorCodeMap,
        fallbackMessage: FALLBACK_MESSAGE,
      });
    }
    throw new ORPCError("INTERNAL_SERVER_ERROR", { message: FALLBACK_MESSAGE, cause: error });
  }
}

/** Staff actor of the control plane; the service re-checks its permission. */
function actorOf<TContext extends RiskTransportContext>(
  context: TContext,
): { userId: string; role: string | null } {
  const actor = context.riskActor ?? context.paymentsActor ?? null;
  if (!actor?.userId) {
    throw new ORPCError("UNAUTHORIZED", { message: "Authentication is required" });
  }
  return { userId: actor.userId, role: actor.role ?? null };
}

type Call<TContext, TInput> = { context: TContext; input: TInput };

// --- DTO mapping ---------------------------------------------------------

function stateDto(state: RiskControlState) {
  return { ...state, updatedAt: state.updatedAt.toISOString() };
}

// --- Role projection -----------------------------------------------------
//
// The event feed and the action gateway carry staff identifiers and free text
// (approval reasons are written by humans and may contain PII). Every DTO is
// projected by role: analysts/auditors get masked identifiers, supervisors get
// one-way hashes, and nested payload keys are treated like the retention
// matrix treats them (secret fields dropped, identifier fields transformed).

type ControlProjection = "analyst" | "auditor" | "supervisor";

const MAX_EVENT_TEXT_LENGTH = 400;

const SECRET_FIELD_TOKENS = new Set([
  "password",
  "passwd",
  "secret",
  "pepper",
  "apikey",
  "privatekey",
  "key",
  "credential",
  "credentials",
  "token",
  "authorization",
  "cookie",
]);

const IDENTIFIER_FIELD_TOKENS = new Set([
  "id",
  "ids",
  "identifier",
  "iban",
  "phone",
  "email",
  "msisdn",
  "card",
  "pan",
  "ip",
  "address",
  "wallet",
  "account",
  "fingerprint",
  "nin",
  "ssn",
  "passport",
  "name",
  "session",
]);

function projectionFor(role: string | null): ControlProjection {
  if (role === "admin" || role === "superAdmin") return "supervisor";
  if (role === "auditor") return "auditor";
  return "analyst";
}

function fieldTokens(field: string): string[] {
  return field
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((token) => token.toLowerCase());
}

function isSecretField(field: string): boolean {
  return fieldTokens(field).some((token) => SECRET_FIELD_TOKENS.has(token));
}

function isIdentifierField(field: string): boolean {
  return fieldTokens(field).some((token) => IDENTIFIER_FIELD_TOKENS.has(token));
}

function projectIdentifier(value: string, projection: ControlProjection): string {
  return projection === "supervisor" ? hashIdentifier(value) : maskIdentifier(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function projectIdentifierValue(value: unknown, projection: ControlProjection): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((entry) => projectIdentifierValue(entry, projection));
  }
  if (typeof value === "string") return projectIdentifier(value, projection);
  if (typeof value === "number" || typeof value === "boolean") {
    return projectIdentifier(String(value), projection);
  }
  if (isPlainObject(value)) return projectRecord(value, projection);
  return value;
}

/** Recursively drop secret fields and project identifier values by key name. */
function projectRecord(
  record: Record<string, unknown>,
  projection: ControlProjection,
  seen: WeakSet<object> = new WeakSet(),
): Record<string, unknown> {
  if (seen.has(record)) return {};
  seen.add(record);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (key === "__proto__" || isSecretField(key)) continue;
    if (isIdentifierField(key)) {
      out[key] = projectIdentifierValue(value, projection);
      continue;
    }
    if (Array.isArray(value)) {
      out[key] = value.map((entry) =>
        isPlainObject(entry) ? projectRecord(entry, projection, seen) : entry,
      );
      continue;
    }
    out[key] = isPlainObject(value) ? projectRecord(value, projection, seen) : value;
  }
  seen.delete(record);
  return out;
}

function clip(value: string): string {
  return value.length > MAX_EVENT_TEXT_LENGTH ? `${value.slice(0, MAX_EVENT_TEXT_LENGTH)}…` : value;
}

/**
 * Event DTO shared with the SSE feed: the raw actor id and the payload blob are
 * never returned. Non-supervisors also get the static title instead of the
 * stored summary, because summaries embed staff free-text reasons.
 */
function eventDto(event: RiskControlEventRecord, role: string | null) {
  const projection = projectionFor(role);
  return {
    seq: event.seq,
    id: event.id,
    type: event.eventType,
    severity: event.severity,
    actorType: event.actorType,
    actorId: projectIdentifier(event.actorId, projection),
    runId: event.runId ?? null,
    actionId: event.actionId ?? null,
    queueId: event.queueId ?? null,
    caseId: event.caseId ?? null,
    title: clip(event.title),
    summary: clip(projection === "supervisor" ? event.summary : event.title),
    payload: {},
    href: event.href ?? null,
    createdAt: event.createdAt.toISOString(),
  };
}

function runDto(run: RiskAgentRunRecord) {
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
    model: run.model,
    promptVersion: run.promptVersion,
    policyVersion: run.policyVersion,
    budget: run.budget,
    usage: run.usage,
    outcome: run.outcome,
    error: run.error,
    createdByType: run.createdByType,
    createdById: run.createdById,
    attempts: run.attempts,
    startedAt: run.startedAt?.toISOString() ?? null,
    completedAt: run.completedAt?.toISOString() ?? null,
    cancelledAt: run.cancelledAt?.toISOString() ?? null,
    createdAt: run.createdAt.toISOString(),
    updatedAt: run.updatedAt.toISOString(),
  };
}

function stepDto(step: RiskAgentStepRecord) {
  return { ...step, createdAt: step.createdAt.toISOString() };
}

function actionDto(action: RiskAgentActionRecord, role: string | null) {
  const projection = projectionFor(role);
  return {
    id: action.id,
    runId: action.runId,
    stepId: action.stepId,
    actionType: action.actionType,
    targetType: action.targetType,
    targetId: projectIdentifier(action.targetId, projection),
    payload: projectRecord(action.payload, projection),
    payloadHash: action.payloadHash,
    riskLevel: action.riskLevel,
    reversibility: action.reversibility,
    status: action.status,
    approvalRequired: action.approvalRequired,
    // Approvals and the proposer are first-class fields: they used to be
    // buried in `result` and reached the client as raw identifiers.
    approvals: action.approvals.map((approver) => ({
      userId: projectIdentifier(approver.userId, projection),
      role: approver.role,
    })),
    proposerType: action.proposerType,
    proposerId: action.proposerId ? projectIdentifier(action.proposerId, projection) : null,
    approvedBy: action.approvedBy ? projectIdentifier(action.approvedBy, projection) : null,
    approvedAt: action.approvedAt?.toISOString() ?? null,
    deniedBy: action.deniedBy ? projectIdentifier(action.deniedBy, projection) : null,
    deniedAt: action.deniedAt?.toISOString() ?? null,
    approvalReason: action.approvalReason,
    executedAt: action.executedAt?.toISOString() ?? null,
    executedBy: action.executedBy ? projectIdentifier(action.executedBy, projection) : null,
    revokedAt: action.revokedAt?.toISOString() ?? null,
    revokedBy: action.revokedBy ? projectIdentifier(action.revokedBy, projection) : null,
    revokeReason: action.revokeReason,
    compensationActionId: action.compensationActionId,
    result: action.result ? projectRecord(action.result, projection) : null,
    error: action.error,
    expiresAt: action.expiresAt.toISOString(),
    createdAt: action.createdAt.toISOString(),
    updatedAt: action.updatedAt.toISOString(),
  };
}

/**
 * The service next-action port carries the deterministic priority fields; the
 * wire DTO additionally projects a stable id and the subject it points at.
 */
function nextActionDto(item: RiskNextActionItem) {
  const subjectType: "queue" | "case" | null = item.queueId ? "queue" : item.caseId ? "case" : null;
  const subjectId = item.queueId ?? item.caseId ?? null;
  return {
    id: `${item.kind}:${item.runId ?? item.actionId ?? subjectId ?? item.priority}`,
    kind: item.kind,
    priority: item.priority,
    title: item.title,
    summary: item.title,
    href: item.href ?? null,
    subjectType,
    subjectId,
    runId: item.runId ?? null,
    actionId: item.actionId ?? null,
    queueId: item.queueId ?? null,
    caseId: item.caseId ?? null,
    dueAt: null,
    createdAt: item.createdAt.toISOString(),
  };
}

// --- Tier 2 subject resolution -------------------------------------------

/** Queue statuses that still accept an investigation. */
const OPEN_QUEUE_STATUSES = new Set(["pending", "in_review", "escalated"]);

const RISK_CASE_STATUSES = new Set<string>(["open", "in_review", "escalated", "closed"]);

function isAdminRole(role: string | null): boolean {
  return role === "admin" || role === "superAdmin";
}

/** Stable, material-change-sensitive version derived from the persisted row. */
function snapshotVersion(updatedAt: Date, status: string): string {
  return `${updatedAt.toISOString()}:${status}`;
}

function assertQueueSubject(
  actor: { userId: string; role: string | null },
  item: AnalystQueueItem,
): void {
  if (!OPEN_QUEUE_STATUSES.has(item.status)) {
    throw new ORPCError("CONFLICT", {
      message: "The queue item is already decided or expired",
    });
  }
  if (
    item.assignedAnalystId &&
    item.assignedAnalystId !== actor.userId &&
    !isAdminRole(actor.role)
  ) {
    throw new ORPCError("FORBIDDEN", {
      message: "The queue item is assigned to another analyst",
    });
  }
}

function caseStatusOf(record: FraudCaseRecord): RiskCaseStatus {
  // The database check constraint limits the column to the four contract
  // values; an unknown value is treated as open rather than hiding the case.
  return RISK_CASE_STATUSES.has(record.status) ? (record.status as RiskCaseStatus) : "open";
}

function assertCaseSubject(
  actor: { userId: string; role: string | null },
  record: FraudCaseRecord,
): void {
  if (
    record.assignedAnalystId &&
    record.assignedAnalystId !== actor.userId &&
    !isAdminRole(actor.role)
  ) {
    throw new ORPCError("FORBIDDEN", {
      message: "The fraud case is assigned to another analyst",
    });
  }
}

// --- Actions -------------------------------------------------------------

/**
 * One action per `riskControlContract` procedure. The composition provides a
 * service backed by the Postgres ledger; the actor is resolved from the
 * transport context and the service enforces the permission matrix.
 */
export function createRiskControlActions<TContext extends RiskTransportContext>() {
  const service = createRiskControlServiceForRequest();
  const fraud = createFraudService();

  return {
    getState: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeRiskControl(async () =>
        stateDto(await service.getState({ actor: actorOf(context) })),
      ),

    updateState: async ({
      context,
      input,
    }: Call<TContext, { expectedVersion: number; patch: RiskControlStatePatch; reason: string }>) =>
      await invokeRiskControl(async () =>
        stateDto(
          await service.updateState({
            actor: actorOf(context),
            expectedVersion: input.expectedVersion,
            patch: { ...input.patch },
            reason: input.reason,
          }),
        ),
      ),

    listEvents: async ({ context, input }: Call<TContext, { after?: number; limit: number }>) =>
      await invokeRiskControl(async () => {
        const actor = actorOf(context);
        const events = await service.listEvents({
          actor,
          after: input.after,
          limit: input.limit,
        });
        // `seq` is the SSE cursor: the last returned event resumes the feed.
        const last = events.at(-1);
        return {
          items: events.map((event) => eventDto(event, actor.role)),
          nextCursor: last ? String(last.seq) : null,
        };
      }),

    listRuns: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        tier?: RiskAgentTier;
        status?: RiskAgentRunStatus;
        subjectType?: "queue" | "case" | "portfolio";
        subjectId?: string;
        limit: number;
      }
    >) =>
      await invokeRiskControl(async () => {
        const runs = await service.listRuns({
          actor: actorOf(context),
          tier: input.tier,
          status: input.status,
          subjectType: input.subjectType,
          subjectId: input.subjectId,
          limit: input.limit,
        });
        // The store exposes one bounded, newest-first page; there is no
        // keyset cursor in the service port yet, so nextCursor stays null.
        return { items: runs.map(runDto), nextCursor: null };
      }),

    getRun: async ({ context, input }: Call<TContext, { runId: string }>) =>
      await invokeRiskControl(async () => {
        const actor = actorOf(context);
        const detail = await service.getRun({ actor, runId: input.runId });
        return {
          run: runDto(detail.run),
          steps: detail.steps.map(stepDto),
          actions: detail.actions.map((action) => actionDto(action, actor.role)),
        };
      }),

    cancelRun: async ({ context, input }: Call<TContext, { runId: string; reason: string }>) =>
      await invokeRiskControl(async () =>
        runDto(
          await service.cancelRun({
            actor: actorOf(context),
            runId: input.runId,
            reason: input.reason,
          }),
        ),
      ),

    requestTier2: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        queueId: string;
        caseKey?: string;
        reason?: string;
      }
    >) =>
      await invokeRiskControl(async () => {
        const actor = actorOf(context);
        // The caller only chooses the queue; the versions and the case status
        // come from the persisted rows, never from the request body.
        const queue = await fraud.getQueueItem(actor, input.queueId);
        assertQueueSubject(actor, queue);

        const caseKey = input.caseKey?.trim() || undefined;
        let caseStatus: RiskCaseStatus | undefined;
        let caseVersion: string | undefined;
        if (caseKey) {
          const record = await getPersistedCase(db, caseKey);
          if (!record) {
            throw new ORPCError("NOT_FOUND", { message: "The fraud case was not found" });
          }
          assertCaseSubject(actor, record);
          caseStatus = caseStatusOf(record);
          caseVersion = snapshotVersion(record.updatedAt, record.status);
        }

        const run = await service.requestTier2({
          actor,
          queueId: queue.id,
          queueVersion: snapshotVersion(queue.updatedAt, queue.status),
          ...(caseKey ? { caseKey, caseVersion, caseStatus } : {}),
          reason: input.reason,
        });
        return runDto(run);
      }),

    startTier3Sweep: async ({
      context,
      input,
    }: Call<
      TContext,
      { scope: Record<string, unknown>; windowStart: string; windowEnd: string }
    >) =>
      await invokeRiskControl(async () =>
        runDto(
          await service.startTier3Sweep({
            actor: actorOf(context),
            scope: { ...input.scope },
            windowStart: input.windowStart,
            windowEnd: input.windowEnd,
          }),
        ),
      ),

    listApprovals: async ({
      context,
      input,
    }: Call<TContext, { status?: RiskActionStatus; limit: number }>) =>
      await invokeRiskControl(async () => {
        const actor = actorOf(context);
        // The human inbox hides expired approvals; the executor path that
        // must still see them calls the store directly. Over-fetch so expired
        // rows do not leave the visible page short.
        const fetched = await service.listApprovals({
          actor,
          status: input.status,
          limit: Math.min(input.limit * 2, 200),
        });
        const now = Date.now();
        const visible =
          input.status === "expired"
            ? fetched
            : fetched.filter((action) => action.expiresAt.getTime() > now);
        // One bounded page; the service port has no keyset cursor yet.
        return {
          items: visible.slice(0, input.limit).map((action) => actionDto(action, actor.role)),
          nextCursor: null,
        };
      }),

    approveAction: async ({
      context,
      input,
    }: Call<TContext, { actionId: string; reason?: string }>) =>
      await invokeRiskControl(async () => {
        const actor = actorOf(context);
        return actionDto(
          await service.approveAction({
            actor,
            actionId: input.actionId,
            reason: input.reason ?? "",
          }),
          actor.role,
        );
      }),

    denyAction: async ({ context, input }: Call<TContext, { actionId: string; reason: string }>) =>
      await invokeRiskControl(async () => {
        const actor = actorOf(context);
        return actionDto(
          await service.denyAction({
            actor,
            actionId: input.actionId,
            reason: input.reason,
          }),
          actor.role,
        );
      }),

    revokeAction: async ({
      context,
      input,
    }: Call<TContext, { actionId: string; reason: string }>) =>
      await invokeRiskControl(async () => {
        const actor = actorOf(context);
        return actionDto(
          await service.revokeAction({
            actor,
            actionId: input.actionId,
            reason: input.reason,
          }),
          actor.role,
        );
      }),

    listNextActions: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeRiskControl(async () => {
        const items = await service.listNextActions({ actor: actorOf(context) });
        return items.map(nextActionDto);
      }),
  };
}
