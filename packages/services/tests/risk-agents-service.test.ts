import { describe, expect, it } from "bun:test";
import type {
  RiskActionStatus,
  RiskActor,
  RiskAgentRunStatus,
  RiskControlState,
} from "../src/risk/agents/contracts";
import {
  RiskAgentError,
  type RiskActionListFilter,
  type RiskAgentActionRecord,
  type RiskAgentOutboxRecord,
  type RiskAgentRunRecord,
  type RiskAgentStepRecord,
  type RiskControlEventRecord,
  type RiskControlStore,
  type RiskNextActionItem,
  type RiskRunListFilter,
} from "../src/risk/agents/ports";
import { isActiveRunStatus } from "../src/risk/agents/state";
import { createRiskControlService } from "../src/risk/agents/service";
import { canonicalJson, sha256Hex } from "../src/risk/fraud/reproducibility";

// --- Fixtures ------------------------------------------------------------

const NOW = new Date("2026-12-15T10:00:00Z");

const analyst: RiskActor = { userId: "user_analyst", role: "analyst" };
const analyst2: RiskActor = { userId: "user_analyst_2", role: "analyst" };
const admin: RiskActor = { userId: "user_admin", role: "admin" };
const admin2: RiskActor = { userId: "user_admin_2", role: "admin" };
const superAdmin: RiskActor = { userId: "user_super", role: "superAdmin" };
const auditor: RiskActor = { userId: "user_auditor", role: "auditor" };

function baseState(overrides: Partial<RiskControlState> = {}): RiskControlState {
  return {
    agentsEnabled: true,
    tier2Enabled: true,
    tier3Enabled: true,
    actionsEnabled: true,
    autoDispatchEnabled: true,
    maxConcurrentRuns: 4,
    maxRunsPerHour: 60,
    dailyBudgetMinor: 50_000,
    spentTodayMinor: 0,
    version: 1,
    updatedBy: "system:test",
    updatedAt: NOW,
    reason: null,
    ...overrides,
  };
}

const ACTION_PAYLOAD = { holdId: "hold_1" };

function payloadHash(payload: Record<string, unknown>): string {
  return sha256Hex(canonicalJson(payload));
}

/** The target-bound hash the service binds an approval to. */
function approvalHash(action: {
  targetType: RiskAgentActionRecord["targetType"];
  targetId: string;
  payload: Record<string, unknown>;
}): string {
  return payloadHash({
    targetType: action.targetType,
    targetId: action.targetId,
    payload: action.payload,
  });
}

function actionRecord(overrides: Partial<RiskAgentActionRecord> = {}): RiskAgentActionRecord {
  const payload = overrides.payload ?? ACTION_PAYLOAD;
  const targetType = overrides.targetType ?? "wallet_hold";
  const targetId = overrides.targetId ?? "hold_1";
  return {
    id: "act_1",
    runId: null,
    stepId: null,
    actionType: "release_hold",
    targetType,
    targetId,
    payload,
    payloadHash: approvalHash({ targetType, targetId, payload }),
    riskLevel: "medium",
    reversibility: "compensable",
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
    result: null,
    error: null,
    idempotencyKey: "action_key_1",
    expiresAt: new Date("2026-12-16T00:00:00Z"),
    proposerType: "agent",
    proposerId: "system:risk-agent",
    createdAt: new Date("2026-12-15T09:00:00Z"),
    updatedAt: new Date("2026-12-15T09:00:00Z"),
    ...overrides,
  };
}

// --- In-memory store -----------------------------------------------------

class MemoryStore implements RiskControlStore {
  state: RiskControlState;
  runs = new Map<string, RiskAgentRunRecord>();
  steps: RiskAgentStepRecord[] = [];
  actions = new Map<string, RiskAgentActionRecord>();
  events: RiskControlEventRecord[] = [];
  outbox = new Map<string, RiskAgentOutboxRecord>();
  private seq = 0;

  constructor(state: RiskControlState) {
    this.state = state;
  }

  async getState(): Promise<RiskControlState> {
    return this.state;
  }

  async updateState(input: {
    patch: Partial<RiskControlState>;
    expectedVersion: number;
    updatedBy: string;
    updatedAt: Date;
    reason: string | null;
  }): Promise<RiskControlState | null> {
    if (this.state.version !== input.expectedVersion) return null;
    this.state = {
      ...this.state,
      ...input.patch,
      version: this.state.version + 1,
      updatedBy: input.updatedBy,
      updatedAt: input.updatedAt,
      reason: input.reason,
    };
    return this.state;
  }

  async appendEvent(event: Omit<RiskControlEventRecord, "seq">): Promise<RiskControlEventRecord> {
    const record: RiskControlEventRecord = { ...event, seq: ++this.seq };
    this.events.push(record);
    return record;
  }

  async listEvents(after: number, limit: number): Promise<readonly RiskControlEventRecord[]> {
    return this.events.filter((event) => event.seq > after).slice(0, limit);
  }

  async createRun(run: RiskAgentRunRecord): Promise<{ run: RiskAgentRunRecord; created: boolean }> {
    const existing = [...this.runs.values()].find(
      (candidate) => candidate.idempotencyKey === run.idempotencyKey,
    );
    if (existing) return { run: existing, created: false };
    this.runs.set(run.id, run);
    return { run, created: true };
  }

  async getRun(runId: string): Promise<RiskAgentRunRecord | null> {
    return this.runs.get(runId) ?? null;
  }

  async findActiveRunByAddress(address: string): Promise<RiskAgentRunRecord | null> {
    return (
      [...this.runs.values()].find(
        (run) => run.address === address && isActiveRunStatus(run.status),
      ) ?? null
    );
  }

  async findActiveRunBySessionId(sessionId: string): Promise<RiskAgentRunRecord | null> {
    return (
      [...this.runs.values()].find(
        (run) => run.harnessSessionId === sessionId && isActiveRunStatus(run.status),
      ) ?? null
    );
  }

  async listRuns(filter: RiskRunListFilter): Promise<readonly RiskAgentRunRecord[]> {
    return [...this.runs.values()]
      .filter(
        (run) =>
          (filter.tier === undefined || run.tier === filter.tier) &&
          (filter.statuses === undefined || filter.statuses.includes(run.status)) &&
          (filter.subjectType === undefined || run.subjectType === filter.subjectType) &&
          (filter.subjectId === undefined || run.subjectId === filter.subjectId),
      )
      .slice(0, filter.limit);
  }

  async updateRun(input: {
    id: string;
    expectedStatus?: RiskAgentRunStatus;
    patch: Partial<RiskAgentRunRecord>;
  }): Promise<RiskAgentRunRecord | null> {
    const run = this.runs.get(input.id);
    if (!run) return null;
    if (input.expectedStatus !== undefined && run.status !== input.expectedStatus) return null;
    const updated = { ...run, ...input.patch };
    this.runs.set(updated.id, updated);
    return updated;
  }

  async appendStep(step: RiskAgentStepRecord): Promise<RiskAgentStepRecord> {
    this.steps.push(step);
    return step;
  }

  async listSteps(runId: string): Promise<readonly RiskAgentStepRecord[]> {
    return this.steps.filter((step) => step.runId === runId);
  }

  async createAction(
    action: RiskAgentActionRecord,
  ): Promise<{ action: RiskAgentActionRecord; created: boolean }> {
    const existing = [...this.actions.values()].find(
      (candidate) => candidate.idempotencyKey === action.idempotencyKey,
    );
    if (existing) return { action: existing, created: false };
    this.actions.set(action.id, action);
    return { action, created: true };
  }

  async getAction(actionId: string): Promise<RiskAgentActionRecord | null> {
    return this.actions.get(actionId) ?? null;
  }

  async updateAction(input: {
    id: string;
    expectedStatuses: readonly RiskActionStatus[];
    patch: Partial<RiskAgentActionRecord>;
  }): Promise<RiskAgentActionRecord | null> {
    const action = this.actions.get(input.id);
    if (!action) return null;
    if (!input.expectedStatuses.includes(action.status)) return null;
    const updated = { ...action, ...input.patch };
    this.actions.set(updated.id, updated);
    return updated;
  }

  async listActions(filter: RiskActionListFilter): Promise<readonly RiskAgentActionRecord[]> {
    return [...this.actions.values()]
      .filter(
        (action) =>
          (filter.statuses === undefined || filter.statuses.includes(action.status)) &&
          (filter.runId === undefined || action.runId === filter.runId) &&
          (filter.targetType === undefined || action.targetType === filter.targetType) &&
          (filter.targetId === undefined || action.targetId === filter.targetId),
      )
      .slice(0, filter.limit);
  }

  async listApprovals(input: {
    statuses?: readonly RiskActionStatus[];
    limit: number;
    now: Date;
  }): Promise<readonly RiskAgentActionRecord[]> {
    return [...this.actions.values()]
      .filter((action) => input.statuses === undefined || input.statuses.includes(action.status))
      .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime())
      .slice(0, input.limit);
  }

  async enqueueOutbox(row: RiskAgentOutboxRecord): Promise<RiskAgentOutboxRecord> {
    const existing = [...this.outbox.values()].find(
      (candidate) => candidate.idempotencyKey === row.idempotencyKey,
    );
    if (existing) return existing;
    this.outbox.set(row.id, row);
    return row;
  }

  async claimOutbox(input: {
    limit: number;
    now: Date;
  }): Promise<readonly RiskAgentOutboxRecord[]> {
    const claimed: RiskAgentOutboxRecord[] = [];
    for (const row of this.outbox.values()) {
      if (claimed.length >= input.limit) break;
      if (row.status !== "pending" || row.availableAt.getTime() > input.now.getTime()) continue;
      const updated: RiskAgentOutboxRecord = {
        ...row,
        status: "processing",
        attempts: row.attempts + 1,
      };
      this.outbox.set(row.id, updated);
      claimed.push(updated);
    }
    return claimed;
  }

  async markOutbox(input: {
    id: string;
    status: RiskAgentOutboxRecord["status"];
    lastError?: string | null;
    availableAt?: Date | null;
    processedAt?: Date | null;
  }): Promise<void> {
    const row = this.outbox.get(input.id);
    if (!row) return;
    this.outbox.set(row.id, {
      ...row,
      status: input.status,
      lastError: input.lastError !== undefined ? input.lastError : row.lastError,
      availableAt: input.availableAt ?? row.availableAt,
      processedAt: input.processedAt !== undefined ? input.processedAt : row.processedAt,
    });
  }

  async listNextActions(input: {
    now: Date;
    limit: number;
  }): Promise<readonly RiskNextActionItem[]> {
    const items: RiskNextActionItem[] = [];
    for (const action of this.actions.values()) {
      if (action.status === "proposed" || action.status === "approved") {
        items.push({
          kind: "approval",
          priority: 10,
          title: `Review ${action.actionType}`,
          href: `/risk/approvals/${action.id}`,
          actionId: action.id,
          runId: action.runId,
          createdAt: action.createdAt,
        });
      }
    }
    for (const run of this.runs.values()) {
      if (run.status === "failed") {
        items.push({
          kind: "failed_run",
          priority: 30,
          title: `Retry run ${run.id}`,
          href: `/risk/agents/${run.id}`,
          runId: run.id,
          createdAt: run.createdAt,
        });
      }
    }
    return items.sort((left, right) => left.priority - right.priority).slice(0, input.limit);
  }
}

// --- Harness -------------------------------------------------------------

interface DispatchCall {
  runId: string;
  address: string;
  message: string;
  budget: { maxSteps: number };
}

function harness(
  options: { state?: Partial<RiskControlState>; hashPayload?: typeof payloadHash | null } = {},
) {
  const store = new MemoryStore(baseState(options.state));
  const dispatched: DispatchCall[] = [];
  const cancelled: { runId: string; address: string }[] = [];
  const executed: RiskAgentActionRecord[] = [];
  const revoked: RiskAgentActionRecord[] = [];
  let dispatchError: Error | null = null;
  let executeError: Error | null = null;
  let tick = 0;

  const dispatcher = {
    async dispatch(input: DispatchCall) {
      dispatched.push(input);
      if (dispatchError) throw dispatchError;
      return { sessionId: `sess_${dispatched.length}` };
    },
    async cancel(input: { runId: string; address: string }) {
      cancelled.push(input);
    },
  };
  const executor = {
    async execute(action: RiskAgentActionRecord) {
      if (executeError) throw executeError;
      executed.push(action);
      return { receipt: { ok: true, executedAt: NOW.toISOString() } };
    },
    async revoke(action: RiskAgentActionRecord, _actor: unknown, _reason: string) {
      revoked.push(action);
      return { receipt: { ok: true, compensationActionId: "act_comp" } };
    },
  };
  const clock = {
    now: () => new Date(NOW.getTime() + tick * 1000),
  };
  const ids = { id: () => `id_${++tick}` };

  const service = createRiskControlService({
    store,
    dispatcher,
    executor,
    clock,
    ids,
    ...(options.hashPayload === null ? {} : { hashPayload: options.hashPayload ?? payloadHash }),
  });

  return {
    store,
    service,
    dispatched,
    cancelled,
    executed,
    revoked,
    setDispatchError: (error: Error | null) => {
      dispatchError = error;
    },
    setExecuteError: (error: Error | null) => {
      executeError = error;
    },
  };
}

async function expectRiskError(
  promise: Promise<unknown>,
  code: RiskAgentError["code"],
): Promise<RiskAgentError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(RiskAgentError);
    const typed = error as RiskAgentError;
    expect(typed.code).toBe(code);
    return typed;
  }
  throw new Error(`Expected RiskAgentError ${code}`);
}

async function expectRangeError(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(RangeError);
    return;
  }
  throw new Error("Expected RangeError");
}

/** Create a Tier 2 run and dispatch it so it is `running` and tool-callable. */
async function runningRun(h: ReturnType<typeof harness>): Promise<RiskAgentRunRecord> {
  const run = await h.service.requestTier2({
    actor: analyst,
    queueId: "q_1",
    queueVersion: "v1",
  });
  await h.service.dispatchPending();
  const stored = await h.store.getRun(run.id);
  if (!stored) throw new Error("Running run not found");
  expect(stored.status).toBe("running");
  return stored;
}

// --- Tests ---------------------------------------------------------------

describe("control state", () => {
  it("applies a kill switch with optimistic concurrency and records an event", async () => {
    const h = harness();
    const updated = await h.service.updateState({
      actor: admin,
      expectedVersion: 1,
      patch: { agentsEnabled: false, tier2Enabled: false },
      reason: "kill-switch drill",
    });
    expect(updated.agentsEnabled).toBe(false);
    expect(updated.tier2Enabled).toBe(false);
    expect(updated.version).toBe(2);
    expect(updated.updatedBy).toBe(admin.userId);
    expect(h.store.events).toHaveLength(1);
    expect(h.store.events[0]?.eventType).toBe("control.state.updated");

    await expectRiskError(
      h.service.updateState({
        actor: admin,
        expectedVersion: 1,
        patch: { agentsEnabled: true },
        reason: "stale tab",
      }),
      "RISK_ACTION_STALE",
    );
  });

  it("requires the kill-switch permission and a valid patch", async () => {
    const h = harness();
    await expectRiskError(
      h.service.updateState({
        actor: analyst,
        expectedVersion: 1,
        patch: { agentsEnabled: false },
        reason: "nope",
      }),
      "RISK_AGENT_FORBIDDEN",
    );
    await expectRangeError(
      h.service.updateState({
        actor: admin,
        expectedVersion: 1,
        patch: { dailyBudgetMinor: -1 },
        reason: "invalid",
      }),
    );
  });
});

describe("control events", () => {
  it("appends and pages events by seq", async () => {
    const h = harness();
    const first = await h.service.recordEvent({
      actor: analyst,
      eventType: "queue.item.claimed",
      title: "Queue item claimed",
      summary: "Analyst claimed queue q_1.",
      queueId: "q_1",
    });
    const second = await h.service.recordEvent({
      actor: admin,
      eventType: "rule.disabled",
      severity: "warning",
      title: "Rule disabled",
      summary: "Rule r_1 disabled.",
    });
    expect(second.seq).toBeGreaterThan(first.seq);
    const page = await h.service.listEvents({ actor: auditor, after: first.seq, limit: 10 });
    expect(page.map((event) => event.id)).toEqual([second.id]);
  });

  it("lets an auditor read but not write", async () => {
    const h = harness();
    expect(await h.service.listEvents({ actor: auditor })).toEqual([]);
    await expectRiskError(
      h.service.recordEvent({
        actor: auditor,
        eventType: "audit.note",
        title: "Note",
        summary: "Auditors cannot write.",
      }),
      "RISK_AGENT_FORBIDDEN",
    );
  });
});

describe("cancelRun", () => {
  it("is idempotent and blocks dispatch", async () => {
    const h = harness();
    const run = await h.service.requestTier2({
      actor: analyst,
      queueId: "q_1",
      queueVersion: "v1",
    });
    const cancelled = await h.service.cancelRun({
      actor: admin,
      runId: run.id,
      reason: "wrong case",
    });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.cancelledBy).toBe(admin.userId);

    const again = await h.service.cancelRun({
      actor: admin,
      runId: run.id,
      reason: "wrong case",
    });
    expect(again.status).toBe("cancelled");
    expect(
      h.store.events.filter((event) => event.eventType === "agent.run.cancelled"),
    ).toHaveLength(1);
    // dispatch + one deduped cancel row
    expect(h.store.outbox.size).toBe(2);

    await h.service.dispatchPending();
    expect(h.dispatched).toHaveLength(0);
    expect(h.cancelled).toHaveLength(1);
  });

  it("rejects cancelling a terminal run that is not cancelled", async () => {
    const h = harness();
    const run = await h.service.requestTier2({
      actor: analyst,
      queueId: "q_1",
      queueVersion: "v1",
    });
    await h.store.updateRun({ id: run.id, patch: { status: "completed" } });
    await expectRiskError(
      h.service.cancelRun({ actor: admin, runId: run.id, reason: "late" }),
      "RISK_ACTION_STALE",
    );
  });

  it("blocks execution of actions from a cancelled run", async () => {
    const h = harness();
    const run = await h.service.requestTier2({
      actor: analyst,
      queueId: "q_1",
      queueVersion: "v1",
    });
    await h.service.cancelRun({ actor: admin, runId: run.id, reason: "stop" });
    h.store.actions.set(
      "act_1",
      actionRecord({ runId: run.id, status: "approved", approvedBy: admin.userId }),
    );
    const result = await h.service.executeApproved();
    expect(result.executed).toBe(0);
    expect(h.executed).toHaveLength(0);
    expect(h.store.actions.get("act_1")?.status).toBe("superseded");
  });
});

describe("requestTier2", () => {
  it("fails closed when agents or Tier 2 are disabled", async () => {
    const h = harness();
    h.store.state = baseState({ agentsEnabled: false });
    await expectRiskError(
      h.service.requestTier2({ actor: analyst, queueId: "q_1", queueVersion: "v1" }),
      "RISK_AGENT_DISABLED",
    );
    h.store.state = baseState({ tier2Enabled: false });
    await expectRiskError(
      h.service.requestTier2({ actor: analyst, queueId: "q_1", queueVersion: "v1" }),
      "RISK_AGENT_DISABLED",
    );
  });

  it("refuses a closed case", async () => {
    const h = harness();
    await expectRiskError(
      h.service.requestTier2({
        actor: analyst,
        queueId: "q_1",
        caseKey: "case_1",
        caseVersion: "v3",
        caseStatus: "closed",
      }),
      "RISK_ACTION_NOT_ALLOWED",
    );
    expect(h.store.runs.size).toBe(0);
  });

  it("dedupes by continuation address", async () => {
    const h = harness();
    const first = await h.service.requestTier2({
      actor: analyst,
      queueId: "q_1",
      caseKey: "case_1",
      caseVersion: "v3",
    });
    const second = await h.service.requestTier2({
      actor: analyst,
      queueId: "q_1",
      caseKey: "case_1",
      caseVersion: "v3",
    });
    expect(second.id).toBe(first.id);
    expect(first.address).toBe("risk-case:case_1:v3");
    expect(h.store.runs.size).toBe(1);
    expect(h.store.outbox.size).toBe(1);
  });
});

describe("startTier3Sweep", () => {
  it("requires an admin role on top of agent:run", async () => {
    const h = harness();
    await expectRiskError(
      h.service.startTier3Sweep({
        actor: analyst,
        scope: { status: "open" },
        windowStart: "2026-12-14T00:00:00Z",
        windowEnd: "2026-12-15T00:00:00Z",
      }),
      "RISK_AGENT_FORBIDDEN",
    );
    const run = await h.service.startTier3Sweep({
      actor: admin,
      scope: { status: "open" },
      windowStart: "2026-12-14T00:00:00Z",
      windowEnd: "2026-12-15T00:00:00Z",
    });
    expect(run.tier).toBe("tier3");
    expect(run.trigger).toBe("manual");
    const again = await h.service.startTier3Sweep({
      actor: admin,
      scope: { status: "open" },
      windowStart: "2026-12-14T00:00:00Z",
      windowEnd: "2026-12-15T00:00:00Z",
    });
    expect(again.id).toBe(run.id);
    expect(h.store.runs.size).toBe(1);
  });

  it("fails closed when Tier 3 is disabled and validates the window", async () => {
    const h = harness();
    h.store.state = baseState({ tier3Enabled: false });
    await expectRiskError(
      h.service.startTier3Sweep({
        actor: admin,
        scope: {},
        windowStart: "2026-12-14T00:00:00Z",
        windowEnd: "2026-12-15T00:00:00Z",
      }),
      "RISK_AGENT_DISABLED",
    );
    h.store.state = baseState();
    await expectRangeError(
      h.service.startTier3Sweep({
        actor: admin,
        scope: {},
        windowStart: "2026-12-15T00:00:00Z",
        windowEnd: "2026-12-14T00:00:00Z",
      }),
    );
  });
});

describe("approveAction", () => {
  it("rejects self-approval by the proposer", async () => {
    const h = harness();
    h.store.actions.set(
      "act_1",
      actionRecord({ proposerType: "human", proposerId: analyst.userId }),
    );
    await expectRiskError(
      h.service.approveAction({ actor: analyst, actionId: "act_1", reason: "mine" }),
      "RISK_APPROVAL_FOUR_EYES",
    );
  });

  it("rejects an analyst approving a high-risk action", async () => {
    const h = harness();
    h.store.actions.set(
      "act_1",
      actionRecord({
        actionType: "unlock_account",
        targetType: "account",
        riskLevel: "high",
        reversibility: "reversible",
      }),
    );
    await expectRiskError(
      h.service.approveAction({ actor: analyst, actionId: "act_1", reason: "please" }),
      "RISK_APPROVAL_FOUR_EYES",
    );
  });

  it("requires two humans for medium risk", async () => {
    const h = harness();
    h.store.actions.set("act_1", actionRecord());
    const first = await h.service.approveAction({
      actor: admin,
      actionId: "act_1",
      reason: "evidence reviewed",
    });
    expect(first.status).toBe("proposed");
    expect(first.approvals.map((approver) => approver.userId)).toEqual([admin.userId]);
    await expectRiskError(
      h.service.approveAction({ actor: admin, actionId: "act_1", reason: "again" }),
      "RISK_APPROVAL_FOUR_EYES",
    );
    const second = await h.service.approveAction({
      actor: admin2,
      actionId: "act_1",
      reason: "second look",
    });
    expect(second.status).toBe("approved");
    expect(second.approvedBy).toBe(admin2.userId);
  });

  it("rejects analysts on a registry action that requires an admin", async () => {
    const h = harness();
    h.store.actions.set("act_1", actionRecord());
    await expectRiskError(
      h.service.approveAction({ actor: analyst, actionId: "act_1", reason: "first" }),
      "RISK_AGENT_FORBIDDEN",
    );
    await expectRiskError(
      h.service.approveAction({ actor: analyst2, actionId: "act_1", reason: "second" }),
      "RISK_AGENT_FORBIDDEN",
    );
    const stored = h.store.actions.get("act_1");
    expect(stored?.status).toBe("proposed");
    expect(stored?.approvals).toEqual([]);
  });

  it("requires a second human when a low-risk definition declares four eyes", async () => {
    const h = harness();
    h.store.actions.set(
      "act_1",
      actionRecord({
        actionType: "pause_mandate",
        targetType: "recurring_mandate",
        targetId: "mandate_1",
        riskLevel: "low",
        reversibility: "reversible",
      }),
    );
    const first = await h.service.approveAction({ actor: analyst, actionId: "act_1" });
    expect(first.status).toBe("proposed");
    expect(first.approvals.map((approver) => approver.userId)).toEqual([analyst.userId]);
    const second = await h.service.approveAction({ actor: analyst2, actionId: "act_1" });
    expect(second.status).toBe("approved");
    expect(second.approvals).toHaveLength(2);
  });

  it("lets an admin approve where the registry allows it", async () => {
    const h = harness();
    h.store.actions.set(
      "act_1",
      actionRecord({
        actionType: "assign_case",
        targetType: "case",
        targetId: "case_1",
        riskLevel: "low",
        reversibility: "reversible",
      }),
    );
    const approved = await h.service.approveAction({ actor: admin, actionId: "act_1" });
    expect(approved.status).toBe("approved");
    expect(approved.approvals.map((approver) => approver.role)).toEqual(["admin"]);
  });

  it("rejects an action whose run is cancelled or terminal", async () => {
    const h = harness();
    const cancelledRun = await h.service.requestTier2({
      actor: analyst,
      queueId: "q_1",
      queueVersion: "v1",
    });
    await h.service.cancelRun({ actor: admin, runId: cancelledRun.id, reason: "stop" });
    h.store.actions.set("act_1", actionRecord({ runId: cancelledRun.id }));
    await expectRiskError(
      h.service.approveAction({ actor: admin, actionId: "act_1", reason: "late" }),
      "RISK_AGENT_RUN_CANCELLED",
    );

    const completedRun = await h.service.requestTier2({
      actor: analyst,
      queueId: "q_2",
      queueVersion: "v1",
    });
    await h.store.updateRun({ id: completedRun.id, patch: { status: "completed" } });
    h.store.actions.set(
      "act_2",
      actionRecord({ id: "act_2", idempotencyKey: "action_key_2", runId: completedRun.id }),
    );
    await expectRiskError(
      h.service.approveAction({ actor: admin, actionId: "act_2", reason: "late" }),
      "RISK_ACTION_STALE",
    );
    expect(h.store.actions.get("act_1")?.status).toBe("proposed");
    expect(h.store.actions.get("act_2")?.status).toBe("proposed");
  });

  it("requires superAdmin + admin for critical risk", async () => {
    const h = harness();
    h.store.actions.set(
      "act_1",
      actionRecord({
        actionType: "capture_hold",
        targetType: "wallet_hold",
        riskLevel: "critical",
        reversibility: "irreversible",
      }),
    );
    const first = await h.service.approveAction({
      actor: admin,
      actionId: "act_1",
      reason: "break glass",
    });
    expect(first.status).toBe("proposed");
    const second = await h.service.approveAction({
      actor: superAdmin,
      actionId: "act_1",
      reason: "break glass",
    });
    expect(second.status).toBe("approved");
    expect(second.approvals.map((approver) => approver.role).sort()).toEqual([
      "admin",
      "superAdmin",
    ]);
  });

  it("approves low risk with one human", async () => {
    const h = harness();
    h.store.actions.set(
      "act_1",
      actionRecord({
        actionType: "assign_case",
        targetType: "case",
        riskLevel: "low",
        reversibility: "reversible",
      }),
    );
    const approved = await h.service.approveAction({ actor: analyst, actionId: "act_1" });
    expect(approved.status).toBe("approved");
  });

  it("rejects expired and payload-changed approvals", async () => {
    const h = harness();
    h.store.actions.set("act_1", actionRecord({ expiresAt: new Date("2026-12-15T09:30:00Z") }));
    await expectRiskError(
      h.service.approveAction({ actor: analyst, actionId: "act_1", reason: "late" }),
      "RISK_APPROVAL_EXPIRED",
    );
    h.store.actions.set(
      "act_2",
      actionRecord({
        id: "act_2",
        idempotencyKey: "action_key_2",
        payloadHash: payloadHash({ holdId: "hold_2" }),
      }),
    );
    await expectRiskError(
      h.service.approveAction({ actor: analyst, actionId: "act_2", reason: "changed" }),
      "RISK_ACTION_STALE",
    );
  });

  it("denies an auditor", async () => {
    const h = harness();
    h.store.actions.set("act_1", actionRecord());
    await expectRiskError(
      h.service.approveAction({ actor: auditor, actionId: "act_1", reason: "audit" }),
      "RISK_AGENT_FORBIDDEN",
    );
  });
});

describe("denyAction", () => {
  it("denies once and is idempotent", async () => {
    const h = harness();
    h.store.actions.set("act_1", actionRecord());
    const denied = await h.service.denyAction({
      actor: analyst,
      actionId: "act_1",
      reason: "insufficient evidence",
    });
    expect(denied.status).toBe("denied");
    expect(denied.deniedBy).toBe(analyst.userId);
    const again = await h.service.denyAction({
      actor: analyst,
      actionId: "act_1",
      reason: "insufficient evidence",
    });
    expect(again.status).toBe("denied");
    expect(
      h.store.events.filter((event) => event.eventType === "agent.action.denied"),
    ).toHaveLength(1);
  });
});

describe("revokeAction", () => {
  it("revokes an executed reversible action with a compensation receipt", async () => {
    const h = harness();
    h.store.actions.set(
      "act_1",
      actionRecord({
        actionType: "assign_case",
        targetType: "case",
        riskLevel: "low",
        reversibility: "reversible",
        status: "executed",
        approvedBy: admin.userId,
      }),
    );
    const revoked = await h.service.revokeAction({
      actor: analyst,
      actionId: "act_1",
      reason: "wrong assignee",
    });
    expect(revoked.status).toBe("revoked");
    expect(revoked.revokedBy).toBe(analyst.userId);
    expect(revoked.compensationActionId).toBe("act_comp");
    expect(h.revoked).toHaveLength(1);
  });

  it("refuses to revoke an irreversible executed action", async () => {
    const h = harness();
    h.store.actions.set(
      "act_1",
      actionRecord({
        actionType: "capture_hold",
        riskLevel: "critical",
        reversibility: "irreversible",
        status: "executed",
      }),
    );
    await expectRiskError(
      h.service.revokeAction({ actor: admin, actionId: "act_1", reason: "undo" }),
      "RISK_ACTION_NOT_REVERSIBLE",
    );
    expect(h.revoked).toHaveLength(0);
  });

  it("refuses a not-yet-executed action through this method", async () => {
    const h = harness();
    h.store.actions.set("act_1", actionRecord({ status: "approved" }));
    await expectRiskError(
      h.service.revokeAction({ actor: admin, actionId: "act_1", reason: "cancel" }),
      "RISK_ACTION_NOT_ALLOWED",
    );
  });

  it("caps revocation by role: an analyst cannot revoke a high-risk action", async () => {
    const h = harness();
    h.store.actions.set(
      "act_1",
      actionRecord({
        actionType: "unlock_account",
        targetType: "account",
        targetId: "acct_1",
        riskLevel: "high",
        reversibility: "reversible",
        status: "executed",
        approvedBy: admin.userId,
      }),
    );
    await expectRiskError(
      h.service.revokeAction({ actor: analyst, actionId: "act_1", reason: "undo" }),
      "RISK_AGENT_FORBIDDEN",
    );
    expect(h.revoked).toHaveLength(0);
    expect(h.store.actions.get("act_1")?.status).toBe("executed");

    const revoked = await h.service.revokeAction({
      actor: admin,
      actionId: "act_1",
      reason: "undo",
    });
    expect(revoked.status).toBe("revoked");
  });

  it("keeps the approval eyes when a revocation receipt is recorded", async () => {
    const h = harness();
    const eyes = [{ userId: admin.userId, role: "admin" as const }];
    h.store.actions.set(
      "act_1",
      actionRecord({
        actionType: "assign_case",
        targetType: "case",
        targetId: "case_1",
        riskLevel: "low",
        reversibility: "reversible",
        status: "executed",
        approvedBy: admin.userId,
        approvals: eyes,
        result: { approvals: eyes },
      }),
    );
    const revoked = await h.service.revokeAction({
      actor: admin,
      actionId: "act_1",
      reason: "wrong assignee",
    });
    expect(revoked.result?.approvals).toEqual(eyes);
    expect(revoked.result?.compensationActionId).toBe("act_comp");
  });
});

describe("dispatchPending", () => {
  it("does not dispatch while agents are disabled", async () => {
    const h = harness();
    await h.service.requestTier2({ actor: analyst, queueId: "q_1", queueVersion: "v1" });
    h.store.state = baseState({ agentsEnabled: false });
    const result = await h.service.dispatchPending();
    expect(result.dispatched).toBe(0);
    expect(h.dispatched).toHaveLength(0);
    const row = [...h.store.outbox.values()][0];
    expect(row?.status).toBe("pending");
    expect(row?.lastError).toBe("AGENTS_DISABLED");
  });

  it("claims an outbox row once and marks the run running", async () => {
    const h = harness();
    const run = await h.service.requestTier2({
      actor: analyst,
      queueId: "q_1",
      queueVersion: "v1",
    });
    const first = await h.service.dispatchPending();
    const second = await h.service.dispatchPending();
    expect(first.dispatched).toBe(1);
    expect(second.claimed).toBe(0);
    expect(h.dispatched).toHaveLength(1);
    expect(h.dispatched[0]?.runId).toBe(run.id);
    expect(h.dispatched[0]?.address).toBe(run.address);
    expect(h.store.runs.get(run.id)?.status).toBe("running");
    expect(h.store.runs.get(run.id)?.harnessSessionId).toBe("sess_1");
    expect([...h.store.outbox.values()][0]?.status).toBe("done");
  });

  it("retries a failed dispatch and dead-letters after the attempt limit", async () => {
    const h = harness();
    await h.service.requestTier2({ actor: analyst, queueId: "q_1", queueVersion: "v1" });
    h.setDispatchError(new Error("harness down"));
    await h.service.dispatchPending();
    expect(h.store.runs.size).toBe(1);
    expect([...h.store.runs.values()][0]?.status).toBe("queued");
    // The retry row is scheduled in the future; force the current row available.
    const makeAvailable = () => {
      for (const row of h.store.outbox.values()) {
        h.store.outbox.set(row.id, { ...row, availableAt: NOW });
      }
    };
    makeAvailable();
    await h.service.dispatchPending();
    makeAvailable();
    await h.service.dispatchPending();
    expect([...h.store.outbox.values()][0]?.status).toBe("dead");
    expect([...h.store.runs.values()][0]?.status).toBe("failed");
  });
});

describe("executeApproved", () => {
  it("does not execute while actions are disabled", async () => {
    const h = harness();
    h.store.actions.set("act_1", actionRecord({ status: "approved", approvedBy: admin.userId }));
    h.store.state = baseState({ actionsEnabled: false });
    const result = await h.service.executeApproved();
    expect(result.executed).toBe(0);
    expect(h.executed).toHaveLength(0);
    expect(h.store.actions.get("act_1")?.status).toBe("approved");
  });

  it("claims and executes an approved action once", async () => {
    const h = harness();
    h.store.actions.set("act_1", actionRecord({ status: "approved", approvedBy: admin.userId }));
    const first = await h.service.executeApproved();
    const second = await h.service.executeApproved();
    expect(first.executed).toBe(1);
    expect(second.claimed).toBe(0);
    expect(h.executed).toHaveLength(1);
    const action = h.store.actions.get("act_1");
    expect(action?.status).toBe("executed");
    expect(action?.result).toEqual({ ok: true, executedAt: NOW.toISOString() });
  });

  it("marks a failed execution and keeps the receipt path closed", async () => {
    const h = harness();
    h.store.actions.set("act_1", actionRecord({ status: "approved", approvedBy: admin.userId }));
    h.setExecuteError(new Error("owning service rejected"));
    const result = await h.service.executeApproved();
    expect(result.failed).toBe(1);
    expect(h.store.actions.get("act_1")?.status).toBe("failed");
  });

  it("supersedes a payload that changed after approval", async () => {
    const h = harness();
    h.store.actions.set(
      "act_1",
      actionRecord({
        status: "approved",
        approvedBy: admin.userId,
        payload: { holdId: "hold_2" },
        payloadHash: approvalHash({
          targetType: "wallet_hold",
          targetId: "hold_1",
          payload: ACTION_PAYLOAD,
        }),
      }),
    );
    const result = await h.service.executeApproved();
    expect(result.executed).toBe(0);
    expect(h.executed).toHaveLength(0);
    expect(h.store.actions.get("act_1")?.status).toBe("superseded");
    expect(h.store.actions.get("act_1")?.error).toBe("PAYLOAD_CHANGED");
  });

  it("supersedes an action whose target changed after approval", async () => {
    const h = harness();
    h.store.actions.set(
      "act_1",
      actionRecord({
        status: "approved",
        approvedBy: admin.userId,
        targetId: "hold_2",
        payloadHash: approvalHash({
          targetType: "wallet_hold",
          targetId: "hold_1",
          payload: ACTION_PAYLOAD,
        }),
      }),
    );
    const result = await h.service.executeApproved();
    expect(result.executed).toBe(0);
    expect(h.executed).toHaveLength(0);
    expect(h.store.actions.get("act_1")?.status).toBe("superseded");
  });

  it("keeps the approval eyes when the execution receipt is recorded", async () => {
    const h = harness();
    const eyes = [
      { userId: admin.userId, role: "admin" as const },
      { userId: admin2.userId, role: "admin" as const },
    ];
    const proposer = { type: "agent", id: "system:risk-agent" };
    h.store.actions.set(
      "act_1",
      actionRecord({
        status: "approved",
        approvedBy: admin2.userId,
        approvals: eyes,
        result: { approvals: eyes, proposer },
      }),
    );
    const result = await h.service.executeApproved();
    expect(result.executed).toBe(1);
    const stored = h.store.actions.get("act_1");
    expect(stored?.status).toBe("executed");
    expect(stored?.result).toMatchObject({ ok: true, executedAt: NOW.toISOString() });
    expect(stored?.result?.approvals).toEqual(eyes);
    expect(stored?.result?.proposer).toEqual(proposer);
  });
});

describe("auditor access", () => {
  it("reads the control plane and cannot mutate it", async () => {
    const h = harness();
    expect(await h.service.getState({ actor: auditor })).toBeDefined();
    expect(await h.service.listRuns({ actor: auditor })).toEqual([]);
    expect(await h.service.listApprovals({ actor: auditor })).toEqual([]);
    expect(await h.service.listNextActions({ actor: auditor })).toEqual([]);

    await expectRiskError(
      h.service.requestTier2({ actor: auditor, queueId: "q_1", queueVersion: "v1" }),
      "RISK_AGENT_FORBIDDEN",
    );
    await expectRiskError(
      h.service.cancelRun({ actor: auditor, runId: "run_1", reason: "audit" }),
      "RISK_AGENT_FORBIDDEN",
    );
    await expectRiskError(
      h.service.revokeAction({ actor: auditor, actionId: "act_1", reason: "audit" }),
      "RISK_AGENT_FORBIDDEN",
    );
  });
});

// --- Agent lifecycle (harness tool gateway) ------------------------------

describe("recordStep", () => {
  it("is idempotent by call id and accounts usage once", async () => {
    const h = harness();
    const run = await runningRun(h);

    const first = await h.service.recordStep({
      runId: run.id,
      callId: "call_1",
      kind: "tool",
      name: "risk_get_case",
      input: { caseId: "case_1", secret: "never-logged" },
      output: { rowCount: 3 },
      status: "ok",
      durationMs: 120,
      tokenIn: 10,
      tokenOut: 5,
      costMinor: 2,
      traceId: "trace_1",
    });
    const replay = await h.service.recordStep({
      runId: run.id,
      callId: "call_1",
      kind: "tool",
      name: "risk_get_case",
      status: "ok",
      durationMs: 999,
      tokenIn: 10,
      tokenOut: 5,
      costMinor: 2,
    });
    expect(replay.id).toBe(first.id);
    expect(h.store.steps).toHaveLength(1);
    expect((await h.store.getRun(run.id))?.usage).toEqual({
      steps: 1,
      toolCalls: 1,
      tokens: 15,
      costMinor: 2,
      elapsedMs: 120,
    });

    await h.service.recordStep({
      runId: run.id,
      callId: "call_2",
      kind: "model",
      name: "model.turn",
      status: "ok",
      durationMs: 30,
      tokenIn: 7,
      tokenOut: 3,
      costMinor: 1,
    });
    expect((await h.store.getRun(run.id))?.usage).toEqual({
      steps: 2,
      toolCalls: 1,
      tokens: 25,
      costMinor: 3,
      elapsedMs: 150,
    });

    const stepEvents = h.store.events.filter((event) => event.eventType === "agent.step");
    expect(stepEvents).toHaveLength(2);
    const payloadText = JSON.stringify(stepEvents[0]?.payload ?? {});
    expect(payloadText).not.toContain("never-logged");
    expect(payloadText).not.toContain("rowCount");
  });

  it("rejects a run that is no longer tool-callable", async () => {
    const cancelled = harness();
    const cancelledRun = await runningRun(cancelled);
    await cancelled.service.cancelRun({
      actor: admin,
      runId: cancelledRun.id,
      reason: "stop",
    });
    await expectRiskError(
      cancelled.service.recordStep({
        runId: cancelledRun.id,
        callId: "late_call",
        kind: "tool",
        name: "risk_get_case",
        status: "ok",
      }),
      "RISK_AGENT_RUN_CANCELLED",
    );
    expect(cancelled.store.steps).toHaveLength(0);

    const completed = harness();
    const completedRun = await runningRun(completed);
    await completed.service.completeRun({
      runId: completedRun.id,
      outcome: { schemaVersion: 1 },
      summary: "done",
    });
    await expectRiskError(
      completed.service.recordStep({
        runId: completedRun.id,
        callId: "after_complete",
        kind: "note",
        name: "late note",
        status: "ok",
      }),
      "RISK_ACTION_STALE",
    );
  });
});

describe("proposeAction", () => {
  it("creates one canonical proposal and dedupes the replay", async () => {
    const h = harness();
    const run = await runningRun(h);
    const proposal = {
      runId: run.id,
      actionType: "add_note" as const,
      targetType: "case" as const,
      targetId: "case_1",
      payload: { note: "evidence reviewed", holdId: "hold_1" },
      rationale: "The evidence supports an explanatory note",
    };

    const first = await h.service.proposeAction(proposal);
    expect(first.created).toBe(true);
    expect(first.action.status).toBe("proposed");
    expect(first.action.proposerType).toBe("agent");
    expect(first.action.proposerId).toBe("system:risk-agent");
    expect(first.action.riskLevel).toBe("low");
    expect(first.action.approvalRequired).toBe(true);
    expect(first.action.expiresAt.getTime()).toBeGreaterThan(first.action.createdAt.getTime());
    expect(first.action.payloadHash).toBe(
      approvalHash({
        targetType: "case",
        targetId: "case_1",
        payload: { note: "evidence reviewed", holdId: "hold_1" },
      }),
    );
    expect(Object.keys(first.action.payload)).toEqual(["holdId", "note"]);

    const replay = await h.service.proposeAction(proposal);
    expect(replay.created).toBe(false);
    expect(replay.action.id).toBe(first.action.id);
    expect(h.store.actions.size).toBe(1);
    expect(
      h.store.events.filter((event) => event.eventType === "agent.action.proposed"),
    ).toHaveLength(1);

    const changedPayload = await h.service.proposeAction({
      ...proposal,
      payload: { note: "different evidence" },
    });
    expect(changedPayload.created).toBe(true);
    expect(changedPayload.action.id).not.toBe(first.action.id);
    expect(h.store.actions.size).toBe(2);
  });

  it("binds the proposal idempotency key to the target", async () => {
    const h = harness();
    const run = await runningRun(h);
    const base = {
      runId: run.id,
      actionType: "add_note" as const,
      targetType: "case" as const,
      payload: { note: "same payload" },
      rationale: "same rationale",
    };
    const first = await h.service.proposeAction({ ...base, targetId: "case_1" });
    const replay = await h.service.proposeAction({ ...base, targetId: "case_1" });
    const otherTarget = await h.service.proposeAction({ ...base, targetId: "case_2" });
    expect(replay.action.id).toBe(first.action.id);
    expect(replay.created).toBe(false);
    expect(otherTarget.created).toBe(true);
    expect(otherTarget.action.id).not.toBe(first.action.id);
  });

  it("fails closed on a disabled switch, a high-risk action and a tier mismatch", async () => {
    const h = harness();
    const run = await runningRun(h);
    const base = {
      runId: run.id,
      targetId: "target_1",
      payload: {},
      rationale: "because",
    };

    h.store.state = baseState({ agentsEnabled: false });
    await expectRiskError(
      h.service.proposeAction({ ...base, actionType: "add_note", targetType: "case" }),
      "RISK_AGENT_DISABLED",
    );

    h.store.state = baseState();
    await expectRiskError(
      h.service.proposeAction({
        ...base,
        actionType: "unlock_account",
        targetType: "account",
      }),
      "RISK_ACTION_NOT_ALLOWED",
    );
    // create_case is allowlisted for Tier 3 only; this is a Tier 2 run.
    await expectRiskError(
      h.service.proposeAction({ ...base, actionType: "create_case", targetType: "case" }),
      "RISK_ACTION_NOT_ALLOWED",
    );
    // release_hold targets a wallet hold, never a case.
    await expectRiskError(
      h.service.proposeAction({ ...base, actionType: "release_hold", targetType: "case" }),
      "RISK_ACTION_NOT_ALLOWED",
    );
    expect(h.store.actions.size).toBe(0);
  });

  it("requires a rationale and an injected payload hasher", async () => {
    const h = harness();
    const run = await runningRun(h);
    await expectRangeError(
      h.service.proposeAction({
        runId: run.id,
        actionType: "add_note",
        targetType: "case",
        targetId: "case_1",
        payload: {},
        rationale: "   ",
      }),
    );

    const noHasher = harness({ hashPayload: null });
    const noHasherRun = await runningRun(noHasher);
    await expectRiskError(
      noHasher.service.proposeAction({
        runId: noHasherRun.id,
        actionType: "add_note",
        targetType: "case",
        targetId: "case_1",
        payload: { note: "hi" },
        rationale: "because",
      }),
      "RISK_ACTION_NOT_ALLOWED",
    );
  });
});

describe("completeRun", () => {
  it("completes once and is idempotent for the same outcome", async () => {
    const h = harness();
    const run = await runningRun(h);
    const outcome = {
      schemaVersion: 1,
      summary: "legitimate",
      recommendedDisposition: "legitimate",
    };

    const completed = await h.service.completeRun({
      runId: run.id,
      outcome,
      summary: "legitimate",
    });
    expect(completed.status).toBe("completed");
    expect(completed.completedAt).toBeInstanceOf(Date);
    expect(completed.outcome).toMatchObject({
      schemaVersion: 1,
      recommendedDisposition: "legitimate",
    });

    const replay = await h.service.completeRun({
      runId: run.id,
      outcome,
      summary: "legitimate",
    });
    expect(replay.id).toBe(run.id);
    expect(replay.status).toBe("completed");
    expect(
      h.store.events.filter((event) => event.eventType === "agent.run.completed"),
    ).toHaveLength(1);

    await expectRiskError(
      h.service.completeRun({
        runId: run.id,
        outcome: { ...outcome, recommendedDisposition: "confirmed_fraud" },
        summary: "changed",
      }),
      "RISK_ACTION_STALE",
    );
  });

  it("rejects an outcome that fails the minimal shape check", async () => {
    const h = harness();
    const run = await runningRun(h);
    await expectRangeError(h.service.completeRun({ runId: run.id, outcome: {}, summary: "x" }));
    await expectRangeError(
      h.service.completeRun({ runId: run.id, outcome: { schemaVersion: 0 }, summary: "x" }),
    );
    await expectRangeError(
      h.service.completeRun({ runId: run.id, outcome: { schemaVersion: 1 }, summary: "  " }),
    );
    expect((await h.store.getRun(run.id))?.status).toBe("running");
  });
});

describe("failRun", () => {
  it("fails once, is idempotent by code, and conflicts on a different code", async () => {
    const h = harness();
    const run = await runningRun(h);
    const failed = await h.service.failRun({
      runId: run.id,
      code: "HARNESS_TIMEOUT",
      message: "no response",
    });
    expect(failed.status).toBe("failed");
    expect(failed.error).toBe("HARNESS_TIMEOUT: no response");
    expect(failed.completedAt).toBeInstanceOf(Date);

    const replay = await h.service.failRun({
      runId: run.id,
      code: "HARNESS_TIMEOUT",
      message: "a different message",
    });
    expect(replay.error).toBe(failed.error);

    await expectRiskError(
      h.service.failRun({ runId: run.id, code: "MODEL_ERROR", message: "boom" }),
      "RISK_ACTION_STALE",
    );
    expect(h.store.events.filter((event) => event.eventType === "agent.run.failed")).toHaveLength(
      1,
    );
  });

  it("fails a queued run (dispatch never started)", async () => {
    const h = harness();
    const queued = await h.service.requestTier2({
      actor: analyst,
      queueId: "q_1",
      queueVersion: "v1",
    });
    expect(queued.status).toBe("queued");
    const failed = await h.service.failRun({
      runId: queued.id,
      code: "DISPATCH_FAILED",
      message: "harness down",
    });
    expect(failed.status).toBe("failed");
  });
});

describe("lifecycle after cancel and after a kill switch", () => {
  it("rejects every lifecycle write on a cancelled run", async () => {
    const h = harness();
    const run = await runningRun(h);
    await h.service.cancelRun({ actor: admin, runId: run.id, reason: "stop" });

    await expectRiskError(
      h.service.recordStep({
        runId: run.id,
        callId: "late_call",
        kind: "tool",
        name: "risk_get_case",
        status: "ok",
      }),
      "RISK_AGENT_RUN_CANCELLED",
    );
    await expectRiskError(
      h.service.proposeAction({
        runId: run.id,
        actionType: "add_note",
        targetType: "case",
        targetId: "case_1",
        payload: {},
        rationale: "late",
      }),
      "RISK_AGENT_RUN_CANCELLED",
    );
    await expectRiskError(
      h.service.completeRun({
        runId: run.id,
        outcome: { schemaVersion: 1 },
        summary: "late",
      }),
      "RISK_AGENT_RUN_CANCELLED",
    );
    await expectRiskError(
      h.service.failRun({ runId: run.id, code: "LATE", message: "late" }),
      "RISK_AGENT_RUN_CANCELLED",
    );
    expect(h.store.steps).toHaveLength(0);
    expect(h.store.actions.size).toBe(0);
  });

  it("still records steps and completes after a kill switch, but blocks proposals", async () => {
    const h = harness();
    const run = await runningRun(h);
    h.store.state = baseState({ agentsEnabled: false, actionsEnabled: false });

    const step = await h.service.recordStep({
      runId: run.id,
      callId: "wind_down",
      kind: "note",
      name: "stopping",
      status: "cancelled",
    });
    expect(step.runId).toBe(run.id);

    const completed = await h.service.completeRun({
      runId: run.id,
      outcome: { schemaVersion: 1, summary: "stopped by kill switch" },
      summary: "stopped by kill switch",
    });
    expect(completed.status).toBe("completed");

    const other = harness();
    const otherRun = await runningRun(other);
    other.store.state = baseState({ agentsEnabled: false });
    await expectRiskError(
      other.service.proposeAction({
        runId: otherRun.id,
        actionType: "add_note",
        targetType: "case",
        targetId: "case_1",
        payload: {},
        rationale: "blocked",
      }),
      "RISK_AGENT_DISABLED",
    );
  });
});
