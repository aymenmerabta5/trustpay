import { ORPCError } from "@orpc/server";
import {
  isRiskAgentError,
  type RiskActionStatus,
  type RiskAgentActionRecord,
  type RiskAgentRunRecord,
  type RiskAgentRunStatus,
  type RiskAgentStepRecord,
  type RiskAgentTier,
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
  RISK_APPROVAL_REQUIRED: "FORBIDDEN",
  RISK_APPROVAL_FOUR_EYES: "FORBIDDEN",
  RISK_APPROVAL_EXPIRED: "CONFLICT",
} as const;

const FALLBACK_MESSAGE = "The risk control operation failed";

/**
 * Keep ORPC errors, turn service validation into BAD_REQUEST and only trust the
 * typed control-plane vocabulary for the rest; an unexpected adapter error must
 * not leak its message to the caller.
 */
async function invokeRiskControl<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ORPCError) throw error;
    if (error instanceof RangeError) {
      throw new ORPCError("BAD_REQUEST", { message: error.message });
    }
    if (isRiskAgentError(error)) {
      return createServiceORPCError(error, {
        codeMap: riskControlErrorCodeMap,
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

function eventDto(event: RiskControlEventRecord) {
  return {
    seq: event.seq,
    id: event.id,
    type: event.eventType,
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

function actionDto(action: RiskAgentActionRecord) {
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
    approvedAt: action.approvedAt?.toISOString() ?? null,
    deniedBy: action.deniedBy,
    deniedAt: action.deniedAt?.toISOString() ?? null,
    approvalReason: action.approvalReason,
    executedAt: action.executedAt?.toISOString() ?? null,
    executedBy: action.executedBy,
    revokedAt: action.revokedAt?.toISOString() ?? null,
    revokedBy: action.revokedBy,
    revokeReason: action.revokeReason,
    compensationActionId: action.compensationActionId,
    result: action.result,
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

// --- Actions -------------------------------------------------------------

/**
 * One action per `riskControlContract` procedure. The composition provides a
 * service backed by the Postgres ledger; the actor is resolved from the
 * transport context and the service enforces the permission matrix.
 */
export function createRiskControlActions<TContext extends RiskTransportContext>() {
  const service = createRiskControlServiceForRequest();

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
        const events = await service.listEvents({
          actor: actorOf(context),
          after: input.after,
          limit: input.limit,
        });
        return { items: events.map(eventDto), nextCursor: null };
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
        return { items: runs.map(runDto), nextCursor: null };
      }),

    getRun: async ({ context, input }: Call<TContext, { runId: string }>) =>
      await invokeRiskControl(async () => {
        const detail = await service.getRun({ actor: actorOf(context), runId: input.runId });
        return {
          run: runDto(detail.run),
          steps: detail.steps.map(stepDto),
          actions: detail.actions.map(actionDto),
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
        caseVersion?: string;
        queueVersion?: string;
        reason?: string;
      }
    >) =>
      await invokeRiskControl(async () =>
        runDto(
          await service.requestTier2({
            actor: actorOf(context),
            queueId: input.queueId,
            caseKey: input.caseKey,
            caseVersion: input.caseVersion,
            queueVersion: input.queueVersion,
            reason: input.reason,
          }),
        ),
      ),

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
        const actions = await service.listApprovals({
          actor: actorOf(context),
          status: input.status,
          limit: input.limit,
        });
        return { items: actions.map(actionDto), nextCursor: null };
      }),

    approveAction: async ({
      context,
      input,
    }: Call<TContext, { actionId: string; reason?: string }>) =>
      await invokeRiskControl(async () =>
        actionDto(
          await service.approveAction({
            actor: actorOf(context),
            actionId: input.actionId,
            reason: input.reason ?? "",
          }),
        ),
      ),

    denyAction: async ({ context, input }: Call<TContext, { actionId: string; reason: string }>) =>
      await invokeRiskControl(async () =>
        actionDto(
          await service.denyAction({
            actor: actorOf(context),
            actionId: input.actionId,
            reason: input.reason,
          }),
        ),
      ),

    revokeAction: async ({
      context,
      input,
    }: Call<TContext, { actionId: string; reason: string }>) =>
      await invokeRiskControl(async () =>
        actionDto(
          await service.revokeAction({
            actor: actorOf(context),
            actionId: input.actionId,
            reason: input.reason,
          }),
        ),
      ),

    listNextActions: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeRiskControl(async () => {
        const items = await service.listNextActions({ actor: actorOf(context) });
        return items.map(nextActionDto);
      }),
  };
}
