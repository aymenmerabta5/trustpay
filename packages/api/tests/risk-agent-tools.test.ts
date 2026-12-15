import { beforeEach, describe, expect, it, mock } from "bun:test";
import { createHmac } from "node:crypto";
import type {
  RiskAgentRunRecord,
  RiskAgentStepRecord,
  RiskControlState,
} from "@repo/services/risk/agents";

// The gateway normally composes the Postgres ledger and the control service
// for one request. This suite only exercises the signed transport, policy and
// idempotency, so those modules are mocked: no database, harness or LLM runs.
// Inert environment values keep the real database module importable without
// touching a server (same pattern as risk-control-jobs.test.ts); mocking the
// database module itself would leak into other test files in this process.
process.env.POSTGRES_PASSWORD ??= "test";
process.env.BETTER_AUTH_SECRET ??= "risk-agent-tools-test-secret-0001";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.NOTIFICATION_TOKEN_ENCRYPTION_KEY ??= "0123456789012345678901234567890123456789012";
process.env.HARNESS_INTERNAL_AUTH_SECRET = "risk-agent-tools-test-secret-0123456789";

const TOOL_PATH = "/api/internal/risk/agent/tool";
const LIFECYCLE_PATH = "/api/internal/risk/agent/lifecycle";
const SECRET = process.env.HARNESS_INTERNAL_AUTH_SECRET;

let activeRun: RiskAgentRunRecord | null = null;
let control: RiskControlState;
let steps: RiskAgentStepRecord[];
let proposeCalls: Record<string, unknown>[];
let completeCalls: Record<string, unknown>[];
let failCalls: Record<string, unknown>[];

const fakeStore = {
  async findActiveRunBySessionId(sessionId: string) {
    return activeRun && activeRun.harnessSessionId === sessionId ? activeRun : null;
  },
  async listSteps() {
    return steps;
  },
  async getState() {
    return control;
  },
};

const fakeService = {
  async recordStep(input: Record<string, unknown>) {
    const callId = input.callId as string;
    const existing = steps.find((step) => step.callId === callId);
    if (existing) return existing;
    const step = {
      id: `step_${steps.length + 1}`,
      runId: input.runId,
      seq: steps.length + 1,
      callId,
      kind: input.kind,
      name: input.name,
      input: input.input ?? {},
      output: input.output ?? {},
      status: input.status,
      durationMs: input.durationMs ?? 0,
      tokenIn: 0,
      tokenOut: 0,
      costMinor: 0,
      error: input.error ?? null,
      traceId: null,
      createdAt: new Date(),
    } as RiskAgentStepRecord;
    steps.push(step);
    return step;
  },
  async proposeAction(input: Record<string, unknown>) {
    proposeCalls.push(input);
    return {
      action: {
        id: "33333333-3333-4333-8333-333333333333",
        actionType: input.actionType,
        targetType: input.targetType,
        targetId: input.targetId,
        status: "proposed",
        riskLevel: "low",
        reversibility: "reversible",
        approvalRequired: true,
        expiresAt: new Date(Date.now() + 60_000),
      },
      created: true,
    };
  },
  async completeRun(input: Record<string, unknown>) {
    completeCalls.push(input);
    return {
      ...(activeRun as RiskAgentRunRecord),
      status: "completed",
      outcome: input.outcome as Record<string, unknown>,
      completedAt: new Date(),
    };
  },
  async failRun(input: Record<string, unknown>) {
    failCalls.push(input);
    return { ...(activeRun as RiskAgentRunRecord), status: "failed" };
  },
};

mock.module("../src/adapters/risk-agents/postgres-store", () => ({
  createRiskControlPostgresStore: () => fakeStore,
}));
mock.module("../src/composition/risk-agents", () => ({
  createRiskControlServiceForRequest: () => fakeService,
}));

const { handleRiskToolRequest, handleRiskLifecycleRequest } =
  await import("../src/risk/agent-tools/gateway");

// --- Fixtures -------------------------------------------------------------

function makeRun(overrides: Partial<RiskAgentRunRecord> = {}): RiskAgentRunRecord {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    tier: "tier2",
    trigger: "manual",
    address: "risk-case:payer:abc:v1",
    harnessSessionId: "session_abc",
    status: "running",
    subjectType: "case",
    subjectId: "payer:abc",
    scope: {
      queueId: "22222222-2222-4222-8222-222222222222",
      caseKey: "payer:abc",
    },
    inputHash: "risk-case:payer:abc:v1",
    idempotencyKey: "tier2:risk-case:payer:abc:v1",
    model: null,
    promptVersion: "risk-control/v1",
    policyVersion: "risk-control-policy/v1",
    budget: {
      maxSteps: 20,
      maxToolCalls: 15,
      maxTokens: 60_000,
      maxWallClockMs: 300_000,
      maxCostMinor: 50,
    },
    usage: { steps: 0, toolCalls: 0, tokens: 0, costMinor: 0, elapsedMs: 0 },
    outcome: null,
    error: null,
    createdByType: "system",
    createdById: "system:risk-agent",
    attempts: 1,
    leaseUntil: null,
    startedAt: new Date(),
    completedAt: null,
    cancelledAt: null,
    cancelledBy: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeControl(overrides: Partial<RiskControlState> = {}): RiskControlState {
  return {
    agentsEnabled: true,
    tier2Enabled: true,
    tier3Enabled: true,
    actionsEnabled: true,
    autoDispatchEnabled: true,
    maxConcurrentRuns: 4,
    maxRunsPerHour: 60,
    dailyBudgetMinor: 0,
    spentTodayMinor: 0,
    version: 1,
    updatedBy: "system:risk-agent",
    updatedAt: new Date(),
    reason: null,
    ...overrides,
  };
}

function makeStep(overrides: Partial<RiskAgentStepRecord> = {}): RiskAgentStepRecord {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    runId: "11111111-1111-4111-8111-111111111111",
    seq: 1,
    callId: "call_prior",
    kind: "tool",
    name: "risk_complete_run",
    input: {},
    output: { ok: true, data: { replayed: true } },
    status: "ok",
    durationMs: 12,
    tokenIn: 0,
    tokenOut: 0,
    costMinor: 0,
    error: null,
    traceId: null,
    createdAt: new Date(),
    ...overrides,
  };
}

function signedRequest(
  path: string,
  body: unknown,
  options: { secret?: string | null; timestamp?: string | null; signature?: string } = {},
): Request {
  const text = JSON.stringify(body);
  const timestamp = options.timestamp === undefined ? String(Date.now()) : options.timestamp;
  const secret = options.secret === undefined ? SECRET : options.secret;
  const signature =
    options.signature ??
    (secret && timestamp
      ? createHmac("sha256", secret)
          .update(`${timestamp}\nPOST\n${path}\n${text}`)
          .digest("base64url")
      : "");
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (timestamp) headers["x-trustpay-harness-timestamp"] = timestamp;
  if (signature) headers["x-trustpay-harness-signature"] = signature;
  return new Request(`http://localhost${path}`, { method: "POST", headers, body: text });
}

function toolBody(tool: string, input: unknown, callId = "call_1") {
  return { harnessSessionId: "session_abc", callId, tool, input };
}

async function callTool(tool: string, input: unknown, callId = "call_1") {
  const response = await handleRiskToolRequest(
    signedRequest(TOOL_PATH, toolBody(tool, input, callId)),
  );
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

function completeRunInput() {
  return {
    summary: "Reviewed the case and found no fraud.",
    outcomeSchemaVersion: 1,
    outcome: { recommendedDisposition: "legitimate" },
  };
}

beforeEach(() => {
  activeRun = makeRun();
  control = makeControl();
  steps = [];
  proposeCalls = [];
  completeCalls = [];
  failCalls = [];
});

// --- Tool gateway ---------------------------------------------------------

describe("risk agent tool gateway transport", () => {
  it("accepts a signed request", async () => {
    const { status, body } = await callTool("risk_complete_run", completeRunInput());
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(completeCalls).toHaveLength(1);
  });

  it("rejects a stale timestamp", async () => {
    const stale = String(Date.now() - 10 * 60_000);
    const response = await handleRiskToolRequest(
      signedRequest(TOOL_PATH, toolBody("risk_complete_run", completeRunInput()), {
        timestamp: stale,
      }),
    );
    expect(response.status).toBe(401);
    expect(completeCalls).toHaveLength(0);
  });

  it("rejects a bad signature", async () => {
    const response = await handleRiskToolRequest(
      signedRequest(TOOL_PATH, toolBody("risk_complete_run", completeRunInput()), {
        signature: "A".repeat(43),
      }),
    );
    expect(response.status).toBe(401);
    expect(completeCalls).toHaveLength(0);
  });

  it("rejects a missing secret", async () => {
    const previous = process.env.HARNESS_INTERNAL_AUTH_SECRET;
    process.env.HARNESS_INTERNAL_AUTH_SECRET = "";
    try {
      const response = await handleRiskToolRequest(
        signedRequest(TOOL_PATH, toolBody("risk_complete_run", completeRunInput())),
      );
      expect(response.status).toBe(503);
    } finally {
      process.env.HARNESS_INTERNAL_AUTH_SECRET = previous;
    }
    expect(completeCalls).toHaveLength(0);
  });

  it("rejects a body over 64 KB", async () => {
    const { status } = await callTool("risk_complete_run", {
      ...completeRunInput(),
      summary: "x".repeat(70_000),
    });
    expect(status).toBe(413);
    expect(completeCalls).toHaveLength(0);
  });
});

describe("risk agent tool gateway policy", () => {
  it("rejects an unknown tool", async () => {
    const { status, body } = await callTool("risk_delete_everything", {});
    expect(status).toBe(403);
    expect((body.error as { code: string }).code).toBe("RISK_ACTION_NOT_ALLOWED");
  });

  it("rejects an unknown or inactive session", async () => {
    activeRun = null;
    const { status, body } = await callTool("risk_get_policy", {});
    expect(status).toBe(404);
    expect((body.error as { code: string }).code).toBe("RISK_AGENT_RUN_NOT_FOUND");
  });

  it("rejects a cancelled run", async () => {
    activeRun = makeRun({ status: "cancelled" });
    const { status, body } = await callTool("risk_get_policy", {});
    expect(status).toBe(409);
    expect((body.error as { code: string }).code).toBe("RISK_AGENT_RUN_CANCELLED");
  });

  it("denies every tool when agents are disabled", async () => {
    control = makeControl({ agentsEnabled: false });
    const { status, body } = await callTool("risk_get_policy", {});
    expect(status).toBe(403);
    expect((body.error as { code: string }).code).toBe("RISK_AGENT_DISABLED");
  });

  it("denies a proposal when actions are disabled", async () => {
    control = makeControl({ actionsEnabled: false });
    const { status, body } = await callTool("risk_propose_action", {
      actionType: "assign_case",
      targetType: "case",
      targetId: "payer:abc",
      payload: { analystId: "analyst_1" },
      rationale: "Assign for review.",
    });
    expect(status).toBe(403);
    expect((body.error as { code: string }).code).toBe("RISK_AGENT_DISABLED");
    expect(proposeCalls).toHaveLength(0);
  });

  it("denies a call once the run budget is exhausted", async () => {
    activeRun = makeRun({
      budget: {
        maxSteps: 20,
        maxToolCalls: 1,
        maxTokens: 60_000,
        maxWallClockMs: 300_000,
        maxCostMinor: 50,
      },
      usage: { steps: 1, toolCalls: 1, tokens: 100, costMinor: 1, elapsedMs: 10 },
    });
    const { status, body } = await callTool("risk_get_policy", {});
    expect(status).toBe(429);
    expect((body.error as { code: string }).code).toBe("RISK_AGENT_BUDGET_EXCEEDED");
  });

  it("restricts Tier 3 proposals to case-level targets", async () => {
    activeRun = makeRun({
      tier: "tier3",
      subjectType: "portfolio",
      subjectId: "scope_hash",
      scope: {
        filters: {},
        windowStart: new Date(0).toISOString(),
        windowEnd: new Date().toISOString(),
      },
    });
    const { status, body } = await callTool("risk_propose_action", {
      actionType: "assign_case",
      targetType: "wallet_hold",
      targetId: "hold_1",
      payload: {},
      rationale: "Wrong target type on purpose.",
    });
    expect(status).toBe(403);
    expect((body.error as { code: string }).code).toBe("RISK_ACTION_NOT_ALLOWED");
    expect(proposeCalls).toHaveLength(0);
  });

  it("proposes an allowlisted action for a Tier 2 run", async () => {
    const { status, body } = await callTool("risk_propose_action", {
      actionType: "assign_case",
      targetType: "case",
      targetId: "payer:abc",
      payload: { analystId: "analyst_1" },
      rationale: "Assign for review.",
    });
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(proposeCalls).toHaveLength(1);
  });
});

describe("risk agent tool gateway idempotency", () => {
  it("returns the prior result for a duplicate callId without re-executing", async () => {
    steps = [makeStep({ callId: "call_prior" })];
    const { status, body } = await callTool(
      "risk_propose_action",
      {
        actionType: "assign_case",
        targetType: "case",
        targetId: "payer:abc",
        payload: {},
        rationale: "Replay.",
      },
      "call_prior",
    );
    expect(status).toBe(200);
    expect(body).toEqual({ ok: true, data: { replayed: true } });
    expect(proposeCalls).toHaveLength(0);
  });
});

describe("risk agent tool gateway complete_run", () => {
  it("stores the structured outcome and completes the run", async () => {
    const { status, body } = await callTool("risk_complete_run", completeRunInput());
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(completeCalls).toHaveLength(1);
    expect(completeCalls[0]?.runId).toBe(activeRun?.id);
    expect(completeCalls[0]?.summary).toBe(completeRunInput().summary);
    expect(completeCalls[0]?.outcome).toMatchObject({
      schemaVersion: 1,
      recommendedDisposition: "legitimate",
    });
  });
});

// --- Lifecycle callback ---------------------------------------------------

describe("risk agent lifecycle callback", () => {
  async function sendLifecycle(eventType: string) {
    const response = await handleRiskLifecycleRequest(
      signedRequest(LIFECYCLE_PATH, { eventType, sessionId: "session_abc" }),
    );
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  }

  it("fails a run that completed without a structured outcome", async () => {
    const { status } = await sendLifecycle("message.completed");
    expect(status).toBe(202);
    expect(failCalls).toHaveLength(1);
    expect(failCalls[0]).toMatchObject({
      runId: activeRun?.id,
      code: "AGENT_NO_OUTPUT",
    });
  });

  it("leaves a run that already stored an outcome", async () => {
    activeRun = makeRun({ outcome: { schemaVersion: 1 } });
    await sendLifecycle("message.completed");
    expect(failCalls).toHaveLength(0);
  });

  it("fails the run when the harness session fails", async () => {
    await sendLifecycle("session.failed");
    expect(failCalls).toHaveLength(1);
    expect(failCalls[0]).toMatchObject({ code: "HARNESS_SESSION_FAILED" });
  });

  it("acknowledges an unknown session without reconciliation", async () => {
    activeRun = null;
    const { status, body } = await sendLifecycle("message.completed");
    expect(status).toBe(202);
    expect(body).toEqual({ ok: true });
    expect(failCalls).toHaveLength(0);
  });

  it("rejects an unsigned callback", async () => {
    const response = await handleRiskLifecycleRequest(
      signedRequest(
        LIFECYCLE_PATH,
        { eventType: "message.completed", sessionId: "session_abc" },
        { signature: "A".repeat(43) },
      ),
    );
    expect(response.status).toBe(401);
    expect(failCalls).toHaveLength(0);
  });
});
