import { beforeEach, describe, expect, it } from "bun:test";
import type { RiskAgentActionRecord } from "@repo/services/risk/agents";

// The adapter imports the database package (which validates the server
// environment at import time) and the case store (which imports the same
// package). These inert values are never used: every query below goes to the
// fake executor, so no database connection is opened.
process.env.POSTGRES_PASSWORD ??= "test";
process.env.BETTER_AUTH_SECRET ??= "risk-action-executor-test-secret-0001";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.NOTIFICATION_TOKEN_ENCRYPTION_KEY ??= "0123456789012345678901234567890123456789012";
process.env.HARNESS_INTERNAL_AUTH_SECRET ??= "risk-action-executor-test-secret-0002";

const { createRiskActionExecutor } = await import("../src/adapters/risk-agents/action-executor");
const { RiskAgentError } = await import("@repo/services/risk/agents");

const ACTION_ID = "11111111-1111-4111-8111-111111111111";
const CASE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ADMIN_ACTOR = { actorType: "user" as const, actorId: "trustpay_admin", role: "admin" };
const ANALYST_ACTOR = {
  actorType: "user" as const,
  actorId: "trustpay_analyst",
  role: "analyst",
};

interface InsertedRow {
  table: unknown;
  values: Record<string, unknown>;
}

let insertedRows: InsertedRow[] = [];
let executedQueries: unknown[] = [];
let executeResponses: unknown[] = [];
let recordedEvents: Record<string, unknown>[] = [];

/**
 * Minimal Drizzle-shaped fake: the executor only inserts control events (and
 * reads them back on an insert replay) and the case store only calls
 * `execute()`. Responses are queued per test; an unqueued query returns no rows.
 */
const fakeDb = {
  insert(table: unknown) {
    return {
      values(values: Record<string, unknown>) {
        return {
          onConflictDoNothing() {
            return {
              async returning() {
                insertedRows.push({ table, values });
                return [{ seq: 1, ...values }];
              },
            };
          },
        };
      },
    };
  },
  async execute(query: unknown) {
    executedQueries.push(query);
    return executeResponses.shift() ?? { rows: [] };
  },
};

const fakeEvents = {
  async record(event: Record<string, unknown>) {
    recordedEvents.push(event);
  },
};

function action(overrides: Partial<RiskAgentActionRecord> = {}): RiskAgentActionRecord {
  return {
    id: ACTION_ID,
    runId: null,
    stepId: null,
    actionType: "request_human",
    targetType: "task",
    targetId: "demo-task",
    payload: {},
    payloadHash: "hash",
    riskLevel: "low",
    reversibility: "reversible",
    status: "executing",
    approvalRequired: true,
    approvals: [],
    approvedBy: "trustpay_admin",
    approvedAt: new Date(),
    deniedBy: null,
    deniedAt: null,
    approvalReason: null,
    executedAt: null,
    executedBy: null,
    revokedAt: null,
    revokedBy: null,
    revokeReason: null,
    compensationActionId: null,
    result: null,
    error: null,
    idempotencyKey: "action:test",
    expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
    proposerType: "agent",
    proposerId: "system:risk-agent",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

/** One `fraud_cases` row in the snake_case shape the raw SQL returns. */
function caseRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const now = new Date();
  return {
    id: CASE_ID,
    case_key: "case_demo_1",
    entity_kind: "device",
    entity_hash: "entity_hash_demo",
    status: "open",
    priority: 2,
    expected_loss_minor: 1200,
    item_count: 1,
    oldest_flagged_at: now,
    sla_due_at: now,
    assigned_analyst_id: null,
    claimed_at: null,
    closed_at: null,
    disposition: null,
    top_reasons: [],
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

function ready(): unknown {
  return { rows: [{ ready: true }] };
}

async function errorOf(promise: Promise<unknown>): Promise<Error & { code: string }> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(RiskAgentError);
    return error as Error & { code: string };
  }
  throw new Error("Expected the promise to reject");
}

describe("risk action executor", () => {
  let executor: ReturnType<typeof createRiskActionExecutor>;

  beforeEach(() => {
    insertedRows = [];
    executedQueries = [];
    executeResponses = [];
    recordedEvents = [];
    executor = createRiskActionExecutor({
      db: fakeDb as never,
      events: fakeEvents,
    });
  });

  it("records one redacted event and a human-review receipt for request_human", async () => {
    const { receipt } = await executor.execute(
      action({ payload: { reason: "do not store me", card: "4111111111111111" } }),
      ADMIN_ACTOR,
    );

    expect(receipt.kind).toBe("human_review");
    expect(receipt.taskId).toBe(ACTION_ID);
    expect(typeof receipt.executedAt).toBe("string");
    expect(insertedRows).toHaveLength(1);
    const values = insertedRows[0]!.values;
    expect(values.eventType).toBe("agent.action.executed");
    expect(values.severity).toBe("info");
    expect(values.actionId).toBe(ACTION_ID);
    expect(values.title).toBe("Human review requested");
    // The action payload is never copied into the feed.
    expect(JSON.stringify(values)).not.toContain("do not store me");
    expect(JSON.stringify(values)).not.toContain("4111111111111111");
    expect(recordedEvents).toHaveLength(1);
    expect(recordedEvents[0]!.seq).toBe(1);
  });

  it("refuses an action type without a registered executor and writes nothing", async () => {
    const error = await errorOf(
      executor.execute(action({ actionType: "release_hold" }), ADMIN_ACTOR),
    );

    expect(error.code).toBe("RISK_ACTION_NOT_ALLOWED");
    expect(error.message).toBe("No executor is registered for this action type");
    expect(insertedRows).toHaveLength(0);
    expect(executedQueries).toHaveLength(0);
  });

  it("rejects a non-admin approver for assign_case before touching the case store", async () => {
    const error = await errorOf(
      executor.execute(
        action({
          actionType: "assign_case",
          targetType: "case",
          payload: { analystId: "trustpay_alice" },
        }),
        ANALYST_ACTOR,
      ),
    );

    expect(error.code).toBe("RISK_AGENT_FORBIDDEN");
    expect(executedQueries).toHaveLength(0);
  });

  it("assigns a case through the case store and receipts the case and analyst ids", async () => {
    executeResponses = [ready(), { rows: [caseRow({ assigned_analyst_id: "trustpay_alice" })] }];

    const { receipt } = await executor.execute(
      action({
        actionType: "assign_case",
        targetType: "case",
        targetId: "case_demo_1",
        payload: { analystId: "trustpay_alice" },
      }),
      ADMIN_ACTOR,
    );

    expect(receipt).toMatchObject({
      kind: "case_assigned",
      caseId: CASE_ID,
      caseKey: "case_demo_1",
      analystId: "trustpay_alice",
    });
    expect(executedQueries).toHaveLength(2);
  });

  it("closes a case with an explicit disposition and receipts the closed status", async () => {
    executeResponses = [
      ready(),
      {
        rows: [caseRow({ status: "closed", disposition: "legitimate", closed_at: new Date() })],
      },
    ];

    const { receipt } = await executor.execute(
      action({
        actionType: "close_case",
        targetType: "case",
        targetId: "case_demo_1",
        payload: { disposition: "legitimate" },
      }),
      ADMIN_ACTOR,
    );

    expect(receipt).toMatchObject({
      kind: "case_closed",
      caseId: CASE_ID,
      status: "closed",
      disposition: "legitimate",
    });
  });

  it("refuses close_case without a valid disposition", async () => {
    const error = await errorOf(
      executor.execute(
        action({ actionType: "close_case", targetType: "case", payload: { disposition: "nope" } }),
        ADMIN_ACTOR,
      ),
    );

    expect(error.code).toBe("RISK_ACTION_NOT_ALLOWED");
    expect(executedQueries).toHaveLength(0);
  });

  it("maps a case-store conflict to RISK_ACTION_STALE", async () => {
    executeResponses = [ready(), { rows: [] }];

    const error = await errorOf(
      executor.execute(
        action({
          actionType: "assign_case",
          targetType: "case",
          targetId: "case_missing",
          payload: { analystId: "trustpay_alice" },
        }),
        ADMIN_ACTOR,
      ),
    );

    expect(error.code).toBe("RISK_ACTION_STALE");
  });

  it("revokes request_human with a no-op receipt and no side effect", async () => {
    const { receipt } = await executor.revoke(action(), ANALYST_ACTOR, "no longer needed");

    expect(receipt).toEqual({ kind: "human_review_revoked", taskId: ACTION_ID });
    expect(insertedRows).toHaveLength(0);
    expect(executedQueries).toHaveLength(0);
  });

  it("never fakes a reopen for close_case", async () => {
    const error = await errorOf(
      executor.revoke(
        action({ actionType: "close_case", targetType: "case" }),
        ADMIN_ACTOR,
        "mistake",
      ),
    );

    expect(error.code).toBe("RISK_ACTION_NOT_REVERSIBLE");
    expect(executedQueries).toHaveLength(0);
  });

  it("re-checks the actor role when revoking a case action", async () => {
    const error = await errorOf(
      executor.revoke(
        action({ actionType: "assign_case", targetType: "case" }),
        ANALYST_ACTOR,
        "mistake",
      ),
    );

    expect(error.code).toBe("RISK_AGENT_FORBIDDEN");
    expect(executedQueries).toHaveLength(0);
  });

  it("refuses to release an assignment when the payload has no reassignment target", async () => {
    const error = await errorOf(
      executor.revoke(
        action({ actionType: "assign_case", targetType: "case", payload: { analystId: "a" } }),
        ADMIN_ACTOR,
        "wrong analyst",
      ),
    );

    expect(error.code).toBe("RISK_ACTION_NOT_REVERSIBLE");
  });

  it("reassigns a case when the payload carries a real inverse target", async () => {
    executeResponses = [ready(), { rows: [caseRow({ assigned_analyst_id: "trustpay_admin" })] }];

    const { receipt } = await executor.revoke(
      action({
        actionType: "assign_case",
        targetType: "case",
        targetId: "case_demo_1",
        payload: { analystId: "trustpay_alice", reassignToAnalystId: "trustpay_admin" },
      }),
      ADMIN_ACTOR,
      "analyst unavailable",
    );

    expect(receipt).toMatchObject({
      kind: "case_reassigned",
      caseId: CASE_ID,
      analystId: "trustpay_admin",
      reason: "analyst unavailable",
    });
    expect(executedQueries).toHaveLength(2);
  });

  it("refuses a revocation handler that does not exist", async () => {
    const error = await errorOf(
      executor.revoke(action({ actionType: "release_hold" }), ADMIN_ACTOR, "n/a"),
    );

    expect(error.code).toBe("RISK_ACTION_NOT_ALLOWED");
    expect(executedQueries).toHaveLength(0);
  });
});
