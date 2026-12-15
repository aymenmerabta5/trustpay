import { beforeEach, describe, expect, it, mock } from "bun:test";
import { createHash, createHmac } from "node:crypto";
import type {
  RiskActionTargetResolver,
  ResolvedRiskActionTarget,
} from "../src/risk/agent-tools/actions";
import type {
  RiskAgentActionRecord,
  RiskAgentRunRecord,
  RiskAgentStepRecord,
  RiskControlEventInput,
  RiskControlEventRecord,
  RiskControlState,
  RiskControlStore,
} from "@repo/services/risk/agents";

// The gateway normally composes the Postgres ledger and the control service
// for one request. This suite exercises the signed transport, policy,
// idempotency, scope and outcome validation; the Postgres store is replaced by
// an in-memory fake and no database, harness or LLM runs. The real composition
// is still loaded (below) so the hasher/executor wiring is covered.
process.env.POSTGRES_PASSWORD ??= "test";
process.env.BETTER_AUTH_SECRET ??= "risk-agent-tools-test-secret-0001";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.NOTIFICATION_TOKEN_ENCRYPTION_KEY ??= "0123456789012345678901234567890123456789012";
process.env.HARNESS_INTERNAL_AUTH_SECRET = "risk-agent-tools-test-secret-0123456789";

const TOOL_PATH = "/api/internal/risk/agent/tool";
const LIFECYCLE_PATH = "/api/internal/risk/agent/lifecycle";
const SECRET = process.env.HARNESS_INTERNAL_AUTH_SECRET;
const QUEUE_A = "22222222-2222-4222-8222-222222222222";
const QUEUE_B = "55555555-5555-4555-8555-555555555555";

let activeRun: RiskAgentRunRecord | null = null;
let control: RiskControlState;
let steps: RiskAgentStepRecord[];
let proposeCalls: Record<string, unknown>[];
let completeCalls: Record<string, unknown>[];
let failCalls: Record<string, unknown>[];
let createdActions: RiskAgentActionRecord[];
let appendedEvents: RiskControlEventRecord[];
let resolveTarget: RiskActionTargetResolver | null;
let proposeError: unknown;
let proposeTargetId: string | null;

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
  async getRun(runId: string) {
    return activeRun && activeRun.id === runId ? activeRun : null;
  },
  async createAction(action: RiskAgentActionRecord) {
    createdActions.push(action);
    return { action, created: true };
  },
  async appendEvent(event: RiskControlEventInput & { id: string; createdAt: Date }) {
    const record: RiskControlEventRecord = { ...event, seq: appendedEvents.length + 1 };
    appendedEvents.push(record);
    return record;
  },
  async updateRun() {
    return activeRun;
  },
  async appendStep(step: RiskAgentStepRecord) {
    steps.push(step);
    return step;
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
    if (proposeError) throw proposeError;
    return {
      action: {
        id: "33333333-3333-4333-8333-333333333333",
        actionType: input.actionType,
        targetType: input.targetType,
        targetId: proposeTargetId ?? input.targetId,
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

// Only the durable store is faked: `createRiskControlServiceForRequest` below
// is the real composition and must wire the hasher and the executor itself.
mock.module("../src/adapters/risk-agents/postgres-store", () => ({
  createRiskControlPostgresStore: () => fakeStore,
}));

const { createRiskAgentToolGateway } = await import("../src/risk/agent-tools/gateway");
const { clampEntityWindowDays } = await import("../src/risk/agent-tools/actions");
const { createRiskControlServiceForRequest, guardExecutionReceipt } =
  await import("../src/composition/risk-agents");
const { RiskError } = await import("@repo/services/risk");

const gateway = createRiskAgentToolGateway({
  loadRuntime: async () => ({
    service: fakeService,
    store: fakeStore,
    resolveTargetScope: async (targetType, targetId) =>
      resolveTarget ? await resolveTarget(targetType, targetId) : null,
  }),
});

const handleRiskToolRequest = gateway.handleToolRequest;
const handleRiskLifecycleRequest = gateway.handleLifecycleRequest;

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
      queueId: QUEUE_A,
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

function makeTier3Run(overrides: Partial<RiskAgentRunRecord> = {}): RiskAgentRunRecord {
  return makeRun({
    tier: "tier3",
    subjectType: "portfolio",
    subjectId: "scope_hash",
    scope: {
      filters: {},
      windowStart: "2026-12-01T00:00:00.000Z",
      windowEnd: "2026-12-08T00:00:00.000Z",
    },
    ...overrides,
  });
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

function canonicalJson(value: unknown): string {
  const normalize = (entry: unknown): unknown => {
    if (Array.isArray(entry)) return entry.map(normalize);
    if (entry && typeof entry === "object") {
      const record = entry as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(record).sort()) {
        const normalized = normalize(record[key]);
        if (normalized !== undefined) out[key] = normalized;
      }
      return out;
    }
    return entry;
  };
  return JSON.stringify(normalize(value));
}

function inputHashOf(input: unknown): string {
  return createHash("sha256")
    .update(canonicalJson(input ?? {}), "utf8")
    .digest("hex");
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

function caseOutcome(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    summary: "No fraud indicators beyond the review threshold.",
    recommendedDisposition: "legitimate",
    confidence: 0.7,
    reasonCodes: ["THRESHOLD_REVIEW"],
    layerFindings: [{ layerId: "qr.payee_binding", verdict: "clear", evidenceId: "ev_1" }],
    evidence: [{ id: "ev_1", kind: "assessment", label: "Tier 1 assessment" }],
    proposedActions: [],
    questionsForAnalyst: [],
    limitations: [],
    ...overrides,
  };
}

function portfolioOutcome(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    scope: {
      windowStart: "2026-12-01T00:00:00.000Z",
      windowEnd: "2026-12-08T00:00:00.000Z",
      filters: {},
    },
    summary: "Sweep summary.",
    counts: { cases: 10, nearSla: 2, overdue: 1, amountMinor: 123_45 },
    clusters: [
      {
        entityType: "device",
        entityHash: "a".repeat(64),
        caseIds: ["payer:abc"],
        risk: "high",
      },
    ],
    slaRisks: [{ caseId: "payer:abc", bucket: "near", owner: "analyst_1" }],
    layerGaps: [{ layerId: "qr.payee_binding", count: 0, note: "No catch in the window." }],
    recommendedCases: [{ caseId: "payer:abc", reason: "Near SLA.", proposedAction: "escalate" }],
    limitations: [],
    ...overrides,
  };
}

function completeRunInput(overrides: Record<string, unknown> = {}) {
  return {
    summary: "Reviewed the case and found no fraud.",
    outcomeSchemaVersion: 1,
    outcome: caseOutcome(),
    ...overrides,
  };
}

function proposalInput(overrides: Record<string, unknown> = {}) {
  return {
    actionType: "assign_case",
    targetType: "case",
    targetId: "payer:abc",
    payload: { analystId: "analyst_1" },
    rationale: "Assign for review.",
    ...overrides,
  };
}

beforeEach(() => {
  activeRun = makeRun();
  control = makeControl();
  steps = [];
  proposeCalls = [];
  completeCalls = [];
  failCalls = [];
  createdActions = [];
  appendedEvents = [];
  resolveTarget = null;
  proposeError = null;
  proposeTargetId = null;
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

  it("denies every tool when the run tier is disabled", async () => {
    control = makeControl({ tier2Enabled: false });
    const { status, body } = await callTool("risk_get_policy", {});
    expect(status).toBe(403);
    expect((body.error as { code: string }).code).toBe("RISK_AGENT_DISABLED");
  });

  it("denies a proposal when actions are disabled", async () => {
    control = makeControl({ actionsEnabled: false });
    const { status, body } = await callTool("risk_propose_action", proposalInput());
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

  it("still accepts a wind-down completion after the budget is exhausted", async () => {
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
    const completion = await callTool("risk_complete_run", completeRunInput(), "call_complete");
    expect(completion.status).toBe(200);
    expect(completion.body.ok).toBe(true);
    expect(completeCalls).toHaveLength(1);
    const proposal = await callTool("risk_propose_action", proposalInput(), "call_propose");
    expect(proposal.status).toBe(429);
    expect(proposeCalls).toHaveLength(0);
  });

  it("denies a prototype-chain action name", async () => {
    const { status, body } = await callTool(
      "risk_propose_action",
      proposalInput({ actionType: "__proto__" }),
    );
    expect(status).toBe(403);
    expect((body.error as { code: string }).code).toBe("RISK_ACTION_NOT_ALLOWED");
    expect(proposeCalls).toHaveLength(0);
  });

  it("restricts Tier 3 proposals to case-level targets", async () => {
    activeRun = makeTier3Run();
    const { status, body } = await callTool(
      "risk_propose_action",
      proposalInput({ targetType: "wallet_hold", targetId: "hold_1" }),
    );
    expect(status).toBe(403);
    expect((body.error as { code: string }).code).toBe("RISK_ACTION_NOT_ALLOWED");
    expect(proposeCalls).toHaveLength(0);
  });

  it("proposes an allowlisted action for a Tier 2 run", async () => {
    const { status, body } = await callTool("risk_propose_action", proposalInput());
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(proposeCalls).toHaveLength(1);
  });

  it("rejects a foreign queue target even when the case key is allowed", async () => {
    const { status, body } = await callTool(
      "risk_propose_action",
      proposalInput({ targetType: "queue", targetId: QUEUE_B }),
    );
    expect(status).toBe(403);
    expect((body.error as { code: string }).code).toBe("RISK_ACTION_NOT_ALLOWED");
    expect(proposeCalls).toHaveLength(0);
  });

  it("rejects a wallet hold that cannot be proven in scope", async () => {
    const unproven = await callTool(
      "risk_propose_action",
      proposalInput({ actionType: "release_hold", targetType: "wallet_hold", targetId: "hold_1" }),
      "call_hold_unproven",
    );
    expect(unproven.status).toBe(403);
    expect(proposeCalls).toHaveLength(0);

    const foreign: ResolvedRiskActionTarget = {
      caseKeys: ["payer:other"],
      queueIds: [QUEUE_B],
      at: new Date(),
      statuses: ["active"],
      entityKinds: ["payer"],
    };
    resolveTarget = async () => foreign;
    const resolvedForeign = await callTool(
      "risk_propose_action",
      proposalInput({ actionType: "release_hold", targetType: "wallet_hold", targetId: "hold_1" }),
      "call_hold_foreign",
    );
    expect(resolvedForeign.status).toBe(403);
    expect(proposeCalls).toHaveLength(0);
  });

  it("accepts a wallet hold resolved to the run's case", async () => {
    resolveTarget = async () => ({
      caseKeys: ["payer:abc"],
      queueIds: [QUEUE_A],
      at: new Date(),
      statuses: ["active"],
      entityKinds: ["payer"],
    });
    const { status } = await callTool(
      "risk_propose_action",
      proposalInput({ actionType: "release_hold", targetType: "wallet_hold", targetId: "hold_1" }),
    );
    expect(status).toBe(200);
    expect(proposeCalls).toHaveLength(1);
  });

  it("rejects a Tier 3 target outside the sweep window", async () => {
    activeRun = makeTier3Run();
    resolveTarget = async () => ({
      caseKeys: ["payer:abc"],
      queueIds: [QUEUE_A],
      at: new Date("2026-11-01T00:00:00.000Z"),
      statuses: ["pending"],
      entityKinds: ["payer"],
    });
    const { status, body } = await callTool(
      "risk_propose_action",
      proposalInput({ targetType: "case" }),
    );
    expect(status).toBe(403);
    expect((body.error as { message: string }).message).toContain("sweep window");
    expect(proposeCalls).toHaveLength(0);
  });

  it("rejects a Tier 3 target outside the normalized filters", async () => {
    activeRun = makeTier3Run({
      scope: {
        filters: { statuses: ["pending"] },
        windowStart: "2026-12-01T00:00:00.000Z",
        windowEnd: "2026-12-08T00:00:00.000Z",
      },
    });
    resolveTarget = async () => ({
      caseKeys: ["payer:abc"],
      queueIds: [QUEUE_A],
      at: new Date("2026-12-03T00:00:00.000Z"),
      statuses: ["closed"],
      entityKinds: ["payer"],
    });
    const { status, body } = await callTool(
      "risk_propose_action",
      proposalInput({ targetType: "case" }),
    );
    expect(status).toBe(403);
    expect((body.error as { message: string }).message).toContain("filters");
    expect(proposeCalls).toHaveLength(0);
  });

  it("maps a domain RiskError to a safe 404", async () => {
    proposeError = new RiskError("RISK_QUEUE_NOT_FOUND", `queue ${QUEUE_A} is missing`);
    const { status, body } = await callTool("risk_propose_action", proposalInput());
    expect(status).toBe(404);
    const error = body.error as { code: string; message: string };
    expect(error.code).toBe("RISK_QUEUE_NOT_FOUND");
    expect(error.message).not.toContain(QUEUE_A);
  });

  it("rejects a foreign case before loading it", async () => {
    const { status, body } = await callTool("risk_get_case", { caseKey: "payer:other" });
    expect(status).toBe(403);
    expect((body.error as { code: string }).code).toBe("RISK_ACTION_NOT_ALLOWED");
  });

  it("caps the envelope returned to the model", async () => {
    proposeTargetId = "x".repeat(20_000);
    const { status, body } = await callTool("risk_propose_action", proposalInput());
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    const data = body.data as { truncated?: boolean; originalBytes?: number };
    expect(data.truncated).toBe(true);
    expect(data.originalBytes).toBeGreaterThan(8 * 1024);
    expect(Buffer.byteLength(JSON.stringify(body), "utf8")).toBeLessThanOrEqual(8 * 1024);
  });
});

describe("entity link window", () => {
  it("clamps to the Tier 3 sweep window", () => {
    expect(clampEntityWindowDays(makeTier3Run(), 90)).toBe(7);
    expect(clampEntityWindowDays(makeTier3Run(), 2)).toBe(2);
  });

  it("clamps a Tier 2 run to its scope window or the default", () => {
    expect(clampEntityWindowDays(makeRun(), 90)).toBe(7);
    expect(
      clampEntityWindowDays(
        makeRun({
          scope: {
            queueId: QUEUE_A,
            caseKey: "payer:abc",
            windowStart: "2026-11-01T00:00:00.000Z",
            windowEnd: "2026-12-01T00:00:00.000Z",
          },
        }),
        90,
      ),
    ).toBe(30);
  });
});

describe("risk agent tool gateway idempotency", () => {
  it("returns the prior result for a duplicate callId and identical call", async () => {
    const input = proposalInput();
    steps = [
      makeStep({
        callId: "call_prior",
        name: "risk_propose_action",
        input: { inputHash: inputHashOf(input) },
      }),
    ];
    const { status, body } = await callTool("risk_propose_action", input, "call_prior");
    expect(status).toBe(200);
    expect(body).toEqual({ ok: true, data: { replayed: true } });
    expect(proposeCalls).toHaveLength(0);
  });

  it("rejects a duplicate callId reused for another tool", async () => {
    steps = [makeStep({ callId: "call_prior", name: "risk_complete_run", input: {} })];
    const { status, body } = await callTool("risk_propose_action", proposalInput(), "call_prior");
    expect(status).toBe(409);
    expect((body.error as { code: string }).code).toBe("RISK_ACTION_STALE");
    expect(proposeCalls).toHaveLength(0);
  });

  it("rejects a duplicate callId reused with a different input", async () => {
    steps = [
      makeStep({
        callId: "call_prior",
        name: "risk_propose_action",
        input: { inputHash: inputHashOf(proposalInput()) },
      }),
    ];
    const { status } = await callTool(
      "risk_propose_action",
      proposalInput({ rationale: "A different rationale." }),
      "call_prior",
    );
    expect(status).toBe(409);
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

  it("accepts a Tier 3 portfolio report on a Tier 3 run", async () => {
    activeRun = makeTier3Run();
    const { status } = await callTool(
      "risk_complete_run",
      completeRunInput({ outcome: portfolioOutcome() }),
    );
    expect(status).toBe(200);
    expect(completeCalls).toHaveLength(1);
  });

  it("rejects an outcome with only a schemaVersion", async () => {
    const { status, body } = await callTool("risk_complete_run", {
      ...completeRunInput(),
      outcome: { schemaVersion: 1 },
    });
    expect(status).toBe(400);
    expect((body.error as { code: string }).code).toBe("RISK_INVALID_INPUT");
    expect(completeCalls).toHaveLength(0);
  });

  it("rejects an outcome schemaVersion that conflicts with the outer version", async () => {
    const { status, body } = await callTool(
      "risk_complete_run",
      completeRunInput({ outcomeSchemaVersion: 2 }),
    );
    expect(status).toBe(400);
    expect((body.error as { message: string }).message).toContain("outcomeSchemaVersion");
    expect(completeCalls).toHaveLength(0);
  });

  it("rejects unknown outcome fields", async () => {
    const { status } = await callTool(
      "risk_complete_run",
      completeRunInput({ outcome: caseOutcome({ injected: true }) }),
    );
    expect(status).toBe(400);
    expect(completeCalls).toHaveLength(0);
  });

  it("rejects a portfolio report on a Tier 2 run", async () => {
    const { status } = await callTool(
      "risk_complete_run",
      completeRunInput({ outcome: portfolioOutcome() }),
    );
    expect(status).toBe(400);
    expect(completeCalls).toHaveLength(0);
  });

  it("rejects oversized outcome arrays", async () => {
    const { status } = await callTool(
      "risk_complete_run",
      completeRunInput({
        outcome: caseOutcome({
          reasonCodes: Array.from({ length: 51 }, (_, index) => `CODE_${index}`),
        }),
      }),
    );
    expect(status).toBe(400);
    expect(completeCalls).toHaveLength(0);
  });
});

// --- Composition ----------------------------------------------------------

describe("risk control composition", () => {
  it("wires the canonical payload hasher used by proposeAction", async () => {
    const service = createRiskControlServiceForRequest();
    const result = await service.proposeAction({
      runId: activeRun!.id,
      actionType: "assign_case",
      targetType: "case",
      targetId: "payer:abc",
      payload: { analystId: "analyst_1" },
      rationale: "Assign for review.",
    });
    expect(result.created).toBe(true);
    expect(result.action.payload).toEqual({ analystId: "analyst_1" });
    expect(result.action.payloadHash).toBe(
      createHash("sha256")
        .update(
          canonicalJson({
            targetType: "case",
            targetId: "payer:abc",
            payload: { analystId: "analyst_1" },
          }),
          "utf8",
        )
        .digest("hex"),
    );
    expect(createdActions).toHaveLength(1);
    expect(appendedEvents).toHaveLength(1);
  });

  it("turns a lost execution receipt into a typed failure", async () => {
    const guarded = guardExecutionReceipt({
      ...fakeStore,
      async updateAction() {
        return null;
      },
    } as unknown as RiskControlStore);

    await expect(
      guarded.updateAction({
        id: "action_1",
        expectedStatuses: ["executing"],
        patch: { status: "executed" },
      }),
    ).rejects.toMatchObject({ code: "RISK_ACTION_STALE" });

    expect(
      await guarded.updateAction({
        id: "action_1",
        expectedStatuses: ["executing"],
        patch: { status: "failed" },
      }),
    ).toBeNull();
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
