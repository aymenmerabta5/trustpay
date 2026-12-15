import { beforeEach, describe, expect, it, mock } from "bun:test";

// Transport-level tests for Mission Control. The Postgres ledger, the fraud
// service and the composition are replaced by in-file fakes: no query runs,
// no harness or LLM is touched. The database package still validates its
// environment at import time, so inert values are provided as in other API
// tests.
process.env.POSTGRES_PASSWORD ??= "test";
process.env.BETTER_AUTH_SECRET ??= "risk-control-procedures-test-secret-0001";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.NOTIFICATION_TOKEN_ENCRYPTION_KEY ??= "0123456789012345678901234567890123456789012";
process.env.HARNESS_INTERNAL_AUTH_SECRET ??= "risk-control-procedures-test-secret-0002";

type JsonRecord = Record<string, unknown>;

const RUN_ID = "11111111-1111-4111-8111-111111111111";
const ACTION_ID = "22222222-2222-4222-8222-222222222222";

function instant(offsetMs = 0): Date {
  return new Date(Date.UTC(2026, 0, 15, 12, 0, 0) + offsetMs);
}

// --- Fixtures ------------------------------------------------------------

function runRecord(overrides: JsonRecord = {}) {
  return {
    id: RUN_ID,
    tier: "tier2",
    trigger: "manual",
    address: "risk-queue:q-1:v1",
    harnessSessionId: null,
    status: "queued",
    subjectType: "queue",
    subjectId: "q-1",
    scope: { queueId: "q-1" },
    inputHash: "input-hash",
    idempotencyKey: "tier2:risk-queue:q-1:v1",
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
    createdByType: "user",
    createdById: "analyst-1",
    attempts: 0,
    leaseUntil: null,
    startedAt: null,
    completedAt: null,
    cancelledAt: null,
    cancelledBy: null,
    createdAt: instant(),
    updatedAt: instant(),
    ...overrides,
  };
}

function actionRecord(overrides: JsonRecord = {}) {
  return {
    id: ACTION_ID,
    runId: RUN_ID,
    stepId: null,
    actionType: "refund",
    targetType: "account",
    targetId: "acct-raw-target",
    payload: {
      accountId: "acct-raw-payload",
      amountMinor: 5000,
      nested: { email: "person@example.com", token: "secret-token" },
    },
    payloadHash: "payload-hash",
    riskLevel: "high",
    reversibility: "compensable",
    status: "proposed",
    approvalRequired: true,
    approvals: [{ userId: "approver-raw", role: "admin" }],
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
    result: {
      approvals: [{ userId: "result-approver-raw", role: "analyst" }],
      proposerType: "human",
      proposerId: "result-proposer-raw",
      denialReason: "customer said their email is person@example.com",
    },
    error: null,
    idempotencyKey: "action-idem-1",
    expiresAt: instant(60_000),
    proposerType: "human",
    proposerId: "proposer-raw",
    createdAt: instant(),
    updatedAt: instant(),
    ...overrides,
  };
}

function eventRecord(seq: number) {
  return {
    seq,
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    eventType: "agent.action.denied",
    severity: "warning",
    actorType: "user",
    actorId: "user-raw-identifier",
    runId: null,
    actionId: null,
    queueId: null,
    caseId: null,
    title: "Risk action denied",
    summary: "refund denied: person@example.com",
    payload: { reason: "person@example.com", token: "secret" },
    href: null,
    createdAt: instant(seq * 1000),
  };
}

function stateRecord() {
  return {
    agentsEnabled: true,
    tier2Enabled: true,
    tier3Enabled: true,
    actionsEnabled: true,
    autoDispatchEnabled: false,
    maxConcurrentRuns: 4,
    maxRunsPerHour: 60,
    dailyBudgetMinor: 5000,
    spentTodayMinor: 0,
    version: 3,
    updatedBy: "admin-1",
    updatedAt: instant(),
    reason: "test",
  };
}

function queueItem(overrides: JsonRecord = {}) {
  return {
    id: "q-1",
    assessmentId: "assessment-1",
    txnId: "txn-1",
    environment: "production",
    flaggedAt: instant(),
    flaggedBy: "model",
    modelName: "fraud-model",
    modelVersion: "v1",
    score: 80,
    decision: "review",
    recommendedAction: "review",
    amountBand: "medium",
    expectedLossMinor: 100,
    thresholdReview: 50,
    thresholdBlock: 90,
    reasonCodes: ["R1"],
    explanations: [],
    amountMinor: 1000,
    currency: "DZD",
    payerUserId: "payer-raw",
    merchantId: "merchant-raw",
    deviceId: null,
    ipAddress: "203.0.113.9",
    priority: 2,
    status: "pending",
    assignedAnalystId: null,
    assignedAt: null,
    slaDueAt: instant(5000),
    disposition: null,
    dispositionSource: null,
    analystId: null,
    dispositionReasonCodes: null,
    decidedAt: null,
    finalLabel: null,
    notes: null,
    supersededByQueueId: null,
    updatedAt: instant(1000),
    ...overrides,
  };
}

// --- Fake fraud service ---------------------------------------------------

class FakeRiskError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "FakeRiskError";
    this.code = code;
  }
}

const fraudCalls = {
  getQueueItem: [] as JsonRecord[],
  claimQueueItem: [] as JsonRecord[],
  assignQueueItem: [] as JsonRecord[],
  setDisposition: [] as JsonRecord[],
  overrideDisposition: [] as JsonRecord[],
};

let currentQueue: JsonRecord = queueItem();
let queueLookupError: unknown = null;
let persistedCase: JsonRecord | null = null;
const persistedCaseCalls: JsonRecord[] = [];

const fraudService = {
  async getQueueItem(actor: unknown, queueId: string) {
    fraudCalls.getQueueItem.push({ actor, queueId });
    if (queueLookupError) {
      const error = queueLookupError;
      queueLookupError = null;
      throw error;
    }
    return currentQueue;
  },
  async claimQueueItem(actor: unknown, input: unknown) {
    fraudCalls.claimQueueItem.push({ actor, input });
    return currentQueue;
  },
  async assignQueueItem(actor: unknown, input: unknown) {
    fraudCalls.assignQueueItem.push({ actor, input });
    return currentQueue;
  },
  async setDisposition(actor: unknown, input: unknown) {
    fraudCalls.setDisposition.push({ actor, input });
    return currentQueue;
  },
  async overrideDisposition(actor: unknown, input: unknown) {
    fraudCalls.overrideDisposition.push({ actor, input });
    return currentQueue;
  },
};

async function getPersistedCaseFake(executor: unknown, caseKey: string) {
  persistedCaseCalls.push({ executor, caseKey });
  return persistedCase;
}

function redactForRoleFake(
  record: JsonRecord,
  role: string,
  fields: readonly string[],
): JsonRecord {
  const projected: JsonRecord = {};
  for (const field of fields) {
    if (!(field in record)) continue;
    const value = record[field];
    if (value === null) {
      projected[field] = null;
    } else {
      projected[field] =
        role === "supervisor"
          ? `hashed:${String(value)}`
          : `masked:${String(value).slice(0, 2)}***`;
    }
  }
  return projected;
}

function maskIdentifierFake(value: string): string {
  return value ? `masked:${value.slice(0, 2)}***` : "";
}

function hashIdentifierFake(value: string): string {
  return value ? `hashed:${value}` : "";
}

function isRiskErrorFake(error: unknown): boolean {
  return error instanceof FakeRiskError;
}

// --- Fake control service -------------------------------------------------

const controlCalls: { method: string; input: JsonRecord }[] = [];
let controlError: unknown = null;
let controlEvents: ReturnType<typeof eventRecord>[] = [];
let controlRuns: ReturnType<typeof runRecord>[] = [];
let controlApprovals: ReturnType<typeof actionRecord>[] = [];
let controlRunDetail: JsonRecord = {
  run: runRecord(),
  steps: [],
  actions: [actionRecord()],
};

async function takeControlError(): Promise<void> {
  if (!controlError) return;
  const error = controlError;
  controlError = null;
  throw error;
}

function record(method: string, input: unknown): JsonRecord {
  const value = (input ?? {}) as JsonRecord;
  controlCalls.push({ method, input: value });
  return value;
}

const controlService = {
  async getState(input: unknown) {
    record("getState", input);
    await takeControlError();
    return stateRecord();
  },
  async updateState(input: unknown) {
    record("updateState", input);
    await takeControlError();
    return stateRecord();
  },
  async listEvents(input: unknown) {
    record("listEvents", input);
    await takeControlError();
    return controlEvents;
  },
  async listRuns(input: unknown) {
    record("listRuns", input);
    await takeControlError();
    return controlRuns;
  },
  async getRun(input: unknown) {
    record("getRun", input);
    await takeControlError();
    return controlRunDetail;
  },
  async cancelRun(input: unknown) {
    record("cancelRun", input);
    await takeControlError();
    return runRecord({ status: "cancelled" });
  },
  async requestTier2(input: unknown) {
    record("requestTier2", input);
    await takeControlError();
    return runRecord();
  },
  async startTier3Sweep(input: unknown) {
    record("startTier3Sweep", input);
    await takeControlError();
    return runRecord({ tier: "tier3" });
  },
  async listApprovals(input: unknown) {
    record("listApprovals", input);
    await takeControlError();
    return controlApprovals;
  },
  async approveAction(input: unknown) {
    record("approveAction", input);
    await takeControlError();
    return actionRecord({ status: "approved" });
  },
  async denyAction(input: unknown) {
    record("denyAction", input);
    await takeControlError();
    return actionRecord({ status: "denied" });
  },
  async revokeAction(input: unknown) {
    record("revokeAction", input);
    await takeControlError();
    return actionRecord({ status: "revoked" });
  },
  async listNextActions(input: unknown) {
    record("listNextActions", input);
    await takeControlError();
    return [];
  },
};

// --- Module mocks ---------------------------------------------------------

mock.module("../src/composition/risk-agents", () => ({
  createRiskControlServiceForRequest: () => controlService,
}));

mock.module("@repo/services/ledger", () => ({
  createLedgerService: () => ({ record: async () => undefined }),
}));

mock.module("@repo/services/risk", () => ({
  createFraudService: () => fraudService,
  createFraudMonitoringService: () => ({}),
  createFraudModelRegistryService: () => ({}),
  createRiskService: () => ({}),
  getPersistedCase: getPersistedCaseFake,
  hashIdentifier: hashIdentifierFake,
  isRiskError: isRiskErrorFake,
  maskIdentifier: maskIdentifierFake,
  redactForRole: redactForRoleFake,
}));

const { RiskAgentError } = await import("@repo/services/risk/agents");
const { createRiskControlActions } = await import("../src/risk/control/actions");
const { createRiskActions } = await import("../src/risk/actions");
const {
  listAgentRunsInputSchema,
  listApprovalsInputSchema,
  requestTier2InputSchema,
  riskAgentActionDtoSchema,
  riskControlEventDtoSchema,
} = await import("../src/risk/control/schemas");

const control = createRiskControlActions();
const riskActions = createRiskActions();

const analyst = { userId: "analyst-1", role: "analyst" };
const auditor = { userId: "auditor-1", role: "auditor" };
const admin = { userId: "admin-1", role: "admin" };

function analystContext() {
  return { riskActor: analyst };
}

function adminContext() {
  return { riskActor: admin };
}

beforeEach(() => {
  controlCalls.length = 0;
  controlError = null;
  controlEvents = [eventRecord(4), eventRecord(5)];
  controlRuns = [runRecord()];
  controlApprovals = [];
  controlRunDetail = { run: runRecord(), steps: [], actions: [actionRecord()] };
  fraudCalls.getQueueItem.length = 0;
  fraudCalls.claimQueueItem.length = 0;
  fraudCalls.assignQueueItem.length = 0;
  fraudCalls.setDisposition.length = 0;
  fraudCalls.overrideDisposition.length = 0;
  currentQueue = queueItem();
  queueLookupError = null;
  persistedCase = null;
  persistedCaseCalls.length = 0;
});

// --- Control procedures --------------------------------------------------

describe("risk control procedures", () => {
  it("resolves the actor from riskActor first and paymentsActor second", async () => {
    await control.getState({ context: analystContext(), input: {} });
    await control.getState({
      context: { paymentsActor: { userId: "payments-1", role: "auditor" } },
      input: {},
    });
    expect(controlCalls.map((call) => call.input.actor)).toEqual([
      { userId: "analyst-1", role: "analyst" },
      { userId: "payments-1", role: "auditor" },
    ]);
  });

  it("rejects an unauthenticated context with UNAUTHORIZED", async () => {
    await expect(control.getState({ context: {}, input: {} })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("serializes events with role redaction and the last seq as cursor", async () => {
    const page = await control.listEvents({
      context: analystContext(),
      input: { limit: 10 },
    });
    expect(page.nextCursor).toBe("5");
    expect(page.items).toHaveLength(2);
    const event = page.items[1]!;
    expect(event.actorId).toBe("masked:us***");
    expect(event.payload).toEqual({});
    // The stored summary embeds a staff reason; analysts see the static title.
    expect(event.summary).toBe("Risk action denied");
    expect(event.createdAt).toBe(instant(5000).toISOString());
    expect(riskControlEventDtoSchema.safeParse(event).success).toBe(true);

    const adminPage = await control.listEvents({
      context: adminContext(),
      input: { limit: 10 },
    });
    expect(adminPage.items[1]!.actorId).toBe("hashed:user-raw-identifier");
    expect(adminPage.items[1]!.payload).toEqual({});
    expect(adminPage.items[1]!.summary).toBe("refund denied: person@example.com");
  });

  it("returns null nextCursor when the event page is empty", async () => {
    controlEvents = [];
    const page = await control.listEvents({ context: analystContext(), input: { limit: 10 } });
    expect(page.nextCursor).toBeNull();
  });

  it("serializes actions with typed approvals and projected identifiers", async () => {
    const analystPage = await control.getRun({
      context: analystContext(),
      input: { runId: RUN_ID },
    });
    const analystAction = analystPage.actions[0]!;
    expect(analystPage.run.createdAt).toBe(instant().toISOString());
    expect(analystAction.targetId).toBe("masked:ac***");
    expect(analystAction.payload.accountId).toBe("masked:ac***");
    expect(analystAction.payload.amountMinor).toBe(5000);
    const nested = analystAction.payload.nested as JsonRecord;
    expect(nested.email).toBe("masked:pe***");
    expect(nested.token).toBeUndefined();
    expect(analystAction.approvals).toEqual([{ userId: "masked:ap***", role: "admin" }]);
    expect(analystAction.proposerType).toBe("human");
    expect(analystAction.proposerId).toBe("masked:pr***");
    expect(riskAgentActionDtoSchema.safeParse(analystAction).success).toBe(true);
    const result = analystAction.result as JsonRecord;
    expect((result.approvals as JsonRecord[])[0]!.userId).toBe("masked:re***");
    expect(result.proposerId).toBe("masked:re***");

    const adminPage = await control.getRun({
      context: adminContext(),
      input: { runId: RUN_ID },
    });
    expect(adminPage.actions[0]!.targetId).toBe("hashed:acct-raw-target");
    expect(adminPage.actions[0]!.payload.accountId).toBe("hashed:acct-raw-payload");
  });

  it("maps service errors onto the contract error codes", async () => {
    async function codeOf(error: unknown, invoke: () => Promise<unknown>): Promise<string> {
      controlError = error;
      try {
        await invoke();
      } catch (caught) {
        return (caught as { code?: string }).code ?? "NO_CODE";
      }
      throw new Error("expected the transport to reject");
    }

    const getRun = () => control.getRun({ context: analystContext(), input: { runId: RUN_ID } });
    const approve = () =>
      control.approveAction({
        context: analystContext(),
        input: { actionId: ACTION_ID, reason: "checked" },
      });

    expect(await codeOf(new RiskAgentError("RISK_AGENT_RUN_NOT_FOUND", "missing"), getRun)).toBe(
      "NOT_FOUND",
    );
    expect(await codeOf(new RiskAgentError("RISK_ACTION_STALE", "stale"), getRun)).toBe("CONFLICT");
    expect(await codeOf(new RiskAgentError("RISK_AGENT_BUDGET_EXCEEDED", "budget"), getRun)).toBe(
      "TOO_MANY_REQUESTS",
    );
    expect(await codeOf(new RiskAgentError("RISK_ACTION_NOT_REVERSIBLE", "nope"), getRun)).toBe(
      "UNPROCESSABLE_CONTENT",
    );
    expect(await codeOf(new RiskAgentError("RISK_APPROVAL_REQUIRED", "reason"), approve)).toBe(
      "BAD_REQUEST",
    );
    expect(
      await codeOf(new RiskAgentError("RISK_ACTION_NOT_ALLOWED", "Risk action not found"), approve),
    ).toBe("NOT_FOUND");
    expect(
      await codeOf(
        new RiskAgentError("RISK_ACTION_NOT_ALLOWED", "A denied action cannot be approved", {
          meta: { status: "denied" },
        }),
        approve,
      ),
    ).toBe("CONFLICT");
    expect(await codeOf(new RangeError("internal detail: person@example.com"), getRun)).toBe(
      "BAD_REQUEST",
    );
    expect(await codeOf(new Error("connection string leaked"), getRun)).toBe(
      "INTERNAL_SERVER_ERROR",
    );
  });

  it("does not forward a RangeError message to the caller", async () => {
    controlError = new RangeError("internal detail: person@example.com");
    await expect(
      control.getRun({ context: analystContext(), input: { runId: RUN_ID } }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "The request is invalid" });
  });

  it("filters expired approvals from the human inbox and keeps the executor page whole", async () => {
    const now = Date.now();
    controlApprovals = [
      actionRecord({ id: "expired", expiresAt: new Date(now - 1000) }),
      actionRecord({ id: "future-1", expiresAt: new Date(now + 60_000) }),
      actionRecord({ id: "future-2", expiresAt: new Date(now + 120_000) }),
    ];

    const page = await control.listApprovals({
      context: analystContext(),
      input: { limit: 2 },
    });
    const request = controlCalls.find((call) => call.method === "listApprovals")!;
    expect(request.input.limit).toBe(4);
    expect(page.items.map((item) => item.id)).toEqual(["future-1", "future-2"]);
    expect(page.nextCursor).toBeNull();
  });

  it("lets an explicit expired filter through", async () => {
    controlApprovals = [actionRecord({ id: "expired", expiresAt: instant(-1000) })];
    const page = await control.listApprovals({
      context: analystContext(),
      input: { status: "expired", limit: 10 },
    });
    expect(page.items.map((item) => item.id)).toEqual(["expired"]);
  });

  it("exposes no cursor it cannot honor", async () => {
    expect(Object.keys(listAgentRunsInputSchema.shape)).not.toContain("cursor");
    expect(Object.keys(listApprovalsInputSchema.shape)).not.toContain("cursor");
    const runs = await control.listRuns({ context: analystContext(), input: { limit: 10 } });
    const approvals = await control.listApprovals({
      context: analystContext(),
      input: { limit: 10 },
    });
    expect(runs.nextCursor).toBeNull();
    expect(approvals.nextCursor).toBeNull();
  });

  it("derives the queue version server-side for an analyst investigate call", async () => {
    // A caller-supplied snapshot version is stripped, never trusted.
    expect(
      requestTier2InputSchema.parse({
        queueId: "q-1",
        queueVersion: "caller-version",
        caseVersion: "caller-version",
      }),
    ).toEqual({ queueId: "q-1" });

    await control.requestTier2({
      context: analystContext(),
      input: { queueId: "q-1", reason: "please investigate" },
    });
    expect(fraudCalls.getQueueItem[0]!.actor).toEqual(analyst);
    const request = controlCalls.find((call) => call.method === "requestTier2")!;
    expect(request.input).toMatchObject({
      actor: analyst,
      queueId: "q-1",
      queueVersion: `${instant(1000).toISOString()}:pending`,
      reason: "please investigate",
    });
    expect(request.input.caseKey).toBeUndefined();
    expect(request.input.caseVersion).toBeUndefined();
  });

  it("derives the case status and version from the persisted case", async () => {
    persistedCase = { status: "closed", assignedAnalystId: null, updatedAt: instant(2000) };
    controlError = new RiskAgentError(
      "RISK_ACTION_NOT_ALLOWED",
      "A closed case cannot be investigated",
    );
    await expect(
      control.requestTier2({
        context: analystContext(),
        input: { queueId: "q-1", caseKey: "payer:abc" },
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(persistedCaseCalls[0]!.caseKey).toBe("payer:abc");
    const request = controlCalls.find((call) => call.method === "requestTier2")!;
    expect(request.input.caseStatus).toBe("closed");
    expect(request.input.caseVersion).toBe(`${instant(2000).toISOString()}:closed`);
    expect(request.input.queueVersion).toBe(`${instant(1000).toISOString()}:pending`);
  });

  it("rejects unknown, closed and foreign Tier 2 subjects", async () => {
    queueLookupError = new FakeRiskError("RISK_QUEUE_NOT_FOUND", "missing queue");
    await expect(
      control.requestTier2({ context: analystContext(), input: { queueId: "q-1" } }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    currentQueue = queueItem({ status: "decided" });
    await expect(
      control.requestTier2({ context: analystContext(), input: { queueId: "q-1" } }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    currentQueue = queueItem({ assignedAnalystId: "other-analyst" });
    await expect(
      control.requestTier2({ context: analystContext(), input: { queueId: "q-1" } }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(controlCalls.some((call) => call.method === "requestTier2")).toBe(false);

    // An admin may investigate an item claimed by somebody else.
    await control.requestTier2({ context: adminContext(), input: { queueId: "q-1" } });
    expect(controlCalls.some((call) => call.method === "requestTier2")).toBe(true);

    currentQueue = queueItem();
    persistedCase = null;
    await expect(
      control.requestTier2({
        context: analystContext(),
        input: { queueId: "q-1", caseKey: "payer:missing" },
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

// --- Analyst queue transport ---------------------------------------------

describe("analyst queue transport", () => {
  it("claims and decides with the analyst actor", async () => {
    const claimed = await riskActions.claimAnalystQueueItem({
      context: analystContext(),
      input: { queueId: "q-1" },
    });
    expect(claimed.id).toBe("q-1");
    expect(claimed.flaggedAt).toBe(instant().toISOString());
    expect(fraudCalls.claimQueueItem[0]!.actor).toEqual(analyst);
    expect(fraudCalls.claimQueueItem[0]!.input).toEqual({ queueId: "q-1" });

    const decided = await riskActions.setAnalystDisposition({
      context: analystContext(),
      input: { queueId: "q-1", disposition: "confirmed_fraud", notes: "confirmed" },
    });
    expect(decided.id).toBe("q-1");
    expect(fraudCalls.setDisposition[0]!.actor).toEqual(analyst);
    expect(fraudCalls.setDisposition[0]!.input).toEqual({
      queueId: "q-1",
      disposition: "confirmed_fraud",
      notes: "confirmed",
    });
  });

  it("assigns and overrides with an admin actor", async () => {
    await riskActions.assignAnalystQueueItem({
      context: adminContext(),
      input: { queueId: "q-1", analystId: "analyst-2" },
    });
    expect(fraudCalls.assignQueueItem[0]!.actor).toEqual(admin);
    expect(fraudCalls.assignQueueItem[0]!.input).toEqual({
      queueId: "q-1",
      analystId: "analyst-2",
    });

    await riskActions.overrideAnalystDisposition({
      context: adminContext(),
      input: { queueId: "q-1", disposition: "legitimate" },
    });
    expect(fraudCalls.overrideDisposition[0]!.actor).toEqual(admin);
    expect(fraudCalls.overrideDisposition[0]!.input).toEqual({
      queueId: "q-1",
      disposition: "legitimate",
    });
  });

  it("refuses assignment for an analyst before touching the service", async () => {
    await expect(
      riskActions.assignAnalystQueueItem({
        context: analystContext(),
        input: { queueId: "q-1", analystId: "analyst-2" },
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(fraudCalls.assignQueueItem).toHaveLength(0);
  });

  it("still lets an auditor read but not decide", async () => {
    await riskActions.getAnalystQueueItem({
      context: { riskActor: auditor },
      input: { queueId: "q-1" },
    });
    expect(fraudCalls.getQueueItem[0]!.actor).toEqual(auditor);
    await expect(
      riskActions.claimAnalystQueueItem({
        context: { riskActor: auditor },
        input: { queueId: "q-1" },
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(fraudCalls.claimQueueItem).toHaveLength(0);
  });
});
