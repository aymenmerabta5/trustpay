// Execution and revocation of approved Mission Control actions (plan §10.4/§10.5).
//
// One allowlisted action type maps to one owning TrustPay service. The executor
// is deliberately small and fails closed: an action type without a registered
// handler throws a typed error instead of returning a receipt, and a case
// mutation is only undone when the case store has a real inverse operation.
//
// The approver's current role is re-checked here (not only at approval time)
// because `assignFraudCase`/`closeFraudCase` are supervisor operations. A role
// that changed after approval must not keep its privilege.

import "server-only";
import { eq } from "drizzle-orm";
import { riskControlEvents } from "@repo/database";
import {
  CaseStoreConflictError,
  CaseStoreUnavailableError,
  assignFraudCase,
  closeFraudCase,
} from "@repo/services/risk";
import {
  RiskAgentError,
  type RiskActionExecutor,
  type RiskAgentActionRecord,
  type RiskControlEventRecord,
  type RiskControlEventSink,
  type RiskEventActorType,
  type RiskEventSeverity,
  type RiskExecutionActor,
} from "@repo/services/risk/agents";

type Database = typeof import("@repo/database").db;
type EventRow = typeof riskControlEvents.$inferSelect;

const EXECUTOR_ACTOR = "system:action-executor";
const CASE_DISPOSITIONS = ["confirmed_fraud", "legitimate", "escalated"] as const;
type CaseDisposition = (typeof CASE_DISPOSITIONS)[number];

function isAdminRole(role: string | null | undefined): boolean {
  return role === "admin" || role === "superAdmin";
}

/** Case assignment/closure are supervisor operations: re-check the live role. */
function requireAdminActor(actor: RiskExecutionActor): void {
  if (!isAdminRole(actor.role)) {
    throw new RiskAgentError(
      "RISK_AGENT_FORBIDDEN",
      "Case actions require an admin or superAdmin actor",
      { meta: { actorId: actor.actorId } },
    );
  }
}

function requireCaseTarget(action: RiskAgentActionRecord): string {
  if (action.targetType !== "case") {
    throw new RiskAgentError(
      "RISK_ACTION_NOT_ALLOWED",
      "Only case targets are registered for this action type",
      { meta: { actionId: action.id, targetType: action.targetType } },
    );
  }
  return action.targetId.trim();
}

function payloadText(payload: Readonly<Record<string, unknown>>, key: string): string | null {
  const value = payload[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function requirePayloadText(
  payload: Readonly<Record<string, unknown>>,
  key: string,
  action: RiskAgentActionRecord,
): string {
  const value = payloadText(payload, key);
  if (!value) {
    throw new RiskAgentError("RISK_ACTION_NOT_ALLOWED", `The action payload is missing ${key}`, {
      meta: { actionId: action.id, actionType: action.actionType },
    });
  }
  return value;
}

function requireDisposition(action: RiskAgentActionRecord): CaseDisposition {
  const value = action.payload.disposition;
  if (typeof value !== "string" || !(CASE_DISPOSITIONS as readonly string[]).includes(value)) {
    throw new RiskAgentError(
      "RISK_ACTION_NOT_ALLOWED",
      "The action payload must carry a valid case disposition",
      { meta: { actionId: action.id, disposition: typeof value === "string" ? value : null } },
    );
  }
  return value as CaseDisposition;
}

/** Map a case-store conflict to the control plane's stale/typed vocabulary. */
async function runCaseMutation<T>(caseKey: string, mutation: () => Promise<T>): Promise<T> {
  try {
    return await mutation();
  } catch (error) {
    if (error instanceof CaseStoreConflictError) {
      throw new RiskAgentError(
        "RISK_ACTION_STALE",
        "The case changed since the action was approved",
        { cause: error, meta: { caseKey } },
      );
    }
    if (error instanceof CaseStoreUnavailableError) {
      throw new RiskAgentError("RISK_ACTION_NOT_ALLOWED", "The fraud case store is unavailable", {
        cause: error,
        meta: { caseKey },
      });
    }
    throw error;
  }
}

function toEventRecord(row: EventRow): RiskControlEventRecord {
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

/**
 * Append one control event and let the optional feed fan-out observe the
 * persisted row. The payload is a small redacted projection (ids and types),
 * never the action payload, and no secret is ever written.
 */
async function appendExecutorEvent(input: {
  db: Database;
  events: RiskControlEventSink;
  action: RiskAgentActionRecord;
  actor: RiskExecutionActor;
}): Promise<RiskControlEventRecord> {
  const { db, events, action, actor } = input;
  const id = crypto.randomUUID();
  const createdAt = new Date();
  const inserted = await db
    .insert(riskControlEvents)
    .values({
      id,
      eventType: "agent.action.executed",
      severity: "info",
      actorType: actor.actorType,
      actorId: actor.actorId,
      runId: action.runId,
      actionId: action.id,
      queueId: null,
      caseId: null,
      title: "Human review requested",
      summary: `Human review requested for ${action.actionType} action ${action.id}.`,
      payload: {
        actionId: action.id,
        actionType: action.actionType,
        targetType: action.targetType,
        executor: EXECUTOR_ACTOR,
      },
      href: `/risk/approvals/${action.id}`,
      createdAt,
    })
    .onConflictDoNothing({ target: riskControlEvents.id })
    .returning();
  const row =
    inserted[0] ??
    (await db.select().from(riskControlEvents).where(eq(riskControlEvents.id, id)).limit(1))[0];
  if (!row) throw new Error("Risk control event insert conflicted without a stored row");
  const record = toEventRecord(row);
  await events.record(record);
  return record;
}

/**
 * Build the allowlisted executor. `db` is the durable ledger connection and
 * `events` observes the control events this adapter appends; the store stays
 * the source of truth.
 */
export function createRiskActionExecutor(dependencies: {
  db: typeof import("@repo/database").db;
  events: RiskControlEventSink;
}): RiskActionExecutor {
  const { db, events } = dependencies;

  async function executeRequestHuman(
    action: RiskAgentActionRecord,
    actor: RiskExecutionActor,
  ): Promise<{ receipt: Record<string, unknown> }> {
    const event = await appendExecutorEvent({ db, events, action, actor });
    return {
      receipt: {
        kind: "human_review",
        taskId: action.id,
        executedAt: event.createdAt.toISOString(),
      },
    };
  }

  async function executeAssignCase(
    action: RiskAgentActionRecord,
    actor: RiskExecutionActor,
  ): Promise<{ receipt: Record<string, unknown> }> {
    requireAdminActor(actor);
    const caseKey = requireCaseTarget(action);
    const analystId = requirePayloadText(action.payload, "analystId", action);
    const now = new Date();
    const record = await runCaseMutation(caseKey, () =>
      assignFraudCase(db, { caseKey, analystId, now }),
    );
    return {
      receipt: {
        kind: "case_assigned",
        caseId: record.id,
        caseKey: record.caseKey,
        analystId: record.assignedAnalystId,
        executedAt: now.toISOString(),
      },
    };
  }

  async function executeCloseCase(
    action: RiskAgentActionRecord,
    actor: RiskExecutionActor,
  ): Promise<{ receipt: Record<string, unknown> }> {
    requireAdminActor(actor);
    const caseKey = requireCaseTarget(action);
    const disposition = requireDisposition(action);
    const now = new Date();
    const record = await runCaseMutation(caseKey, () =>
      closeFraudCase(db, { caseKey, disposition, now }),
    );
    return {
      receipt: {
        kind: "case_closed",
        caseId: record.id,
        caseKey: record.caseKey,
        status: record.status,
        disposition: record.disposition,
        executedAt: now.toISOString(),
      },
    };
  }

  return {
    async execute(action, actor) {
      switch (action.actionType) {
        case "request_human":
          return await executeRequestHuman(action, actor);
        case "assign_case":
          return await executeAssignCase(action, actor);
        case "close_case":
          return await executeCloseCase(action, actor);
        default:
          throw new RiskAgentError(
            "RISK_ACTION_NOT_ALLOWED",
            "No executor is registered for this action type",
            { meta: { actionId: action.id, actionType: action.actionType } },
          );
      }
    },

    async revoke(action, actor, reason) {
      switch (action.actionType) {
        case "request_human":
          // Nothing external happened: revoking the task is a no-op receipt.
          return { receipt: { kind: "human_review_revoked", taskId: action.id } };
        case "assign_case": {
          requireAdminActor(actor);
          const caseKey = requireCaseTarget(action);
          // The case store has no release operation. A reassignment is a real
          // inverse only when the approved payload names the target analyst.
          const reassignTo =
            payloadText(action.payload, "reassignToAnalystId") ??
            payloadText(action.payload, "previousAnalystId");
          if (!reassignTo) {
            throw new RiskAgentError(
              "RISK_ACTION_NOT_REVERSIBLE",
              "The case store cannot release an assignment; provide a reassignment target",
              { meta: { actionId: action.id, caseKey } },
            );
          }
          const now = new Date();
          const record = await runCaseMutation(caseKey, () =>
            assignFraudCase(db, { caseKey, analystId: reassignTo, now }),
          );
          return {
            receipt: {
              kind: "case_reassigned",
              caseId: record.id,
              caseKey: record.caseKey,
              analystId: record.assignedAnalystId,
              reason,
              executedAt: now.toISOString(),
            },
          };
        }
        case "close_case":
          requireAdminActor(actor);
          // No reopen operation exists in the case store: never fake an undo.
          throw new RiskAgentError(
            "RISK_ACTION_NOT_REVERSIBLE",
            "A closed case cannot be reopened by the control plane",
            { meta: { actionId: action.id, caseKey: action.targetId } },
          );
        default:
          throw new RiskAgentError(
            "RISK_ACTION_NOT_ALLOWED",
            "No revocation handler is registered for this action type",
            { meta: { actionId: action.id, actionType: action.actionType } },
          );
      }
    },
  };
}
