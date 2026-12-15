import { beforeEach, describe, expect, it, mock } from "bun:test";

// `registry.ts` pulls in the database package, which validates the server
// environment at import time. These inert values are never used: the risk
// control composition is mocked below and no query runs in this file.
process.env.POSTGRES_PASSWORD ??= "test";
process.env.BETTER_AUTH_SECRET ??= "risk-control-jobs-test-secret-0001";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.NOTIFICATION_TOKEN_ENCRYPTION_KEY ??= "0123456789012345678901234567890123456789012";
process.env.HARNESS_INTERNAL_AUTH_SECRET ??= "risk-control-jobs-test-secret-0002";

interface LimitCall {
  limit?: number;
}

interface UpdateCall {
  actor: { userId: string; role: string };
  expectedVersion: number;
  patch: Record<string, unknown>;
  reason: string;
}

let dispatchCalls: LimitCall[] = [];
let executeCalls: LimitCall[] = [];
let getStateCalls: { actor: unknown }[] = [];
let updateCalls: UpdateCall[] = [];
let stateVersion = 7;
let updateStateError: unknown = null;

const fakeService = {
  async dispatchPending(input: LimitCall) {
    dispatchCalls.push(input);
    return { claimed: 1, dispatched: 1, cancelled: 0, skipped: 0, failed: 0 };
  },
  async executeApproved(input: LimitCall) {
    executeCalls.push(input);
    return { claimed: 1, executed: 1, failed: 0, skipped: 0 };
  },
  async getState(input: { actor: unknown }) {
    getStateCalls.push(input);
    return { version: stateVersion };
  },
  async updateState(input: UpdateCall) {
    updateCalls.push(input);
    if (updateStateError) throw updateStateError;
    return { version: input.expectedVersion + 1, spentTodayMinor: 0 };
  },
};

mock.module("../src/composition/risk-agents", () => ({
  createRiskControlServiceForRequest: () => fakeService,
}));

const { jobDefinitions, jobHandlers } = await import("../src/workers/jobs/registry");
const { RiskAgentError } = await import("@repo/services/risk/agents");

function context(payload: Record<string, unknown> = {}, signal?: AbortSignal) {
  return {
    runId: "run_test",
    attempt: 1,
    signal: signal ?? new AbortController().signal,
    payload,
  };
}

beforeEach(() => {
  dispatchCalls = [];
  executeCalls = [];
  getStateCalls = [];
  updateCalls = [];
  stateVersion = 7;
  updateStateError = null;
});

describe("risk control jobs", () => {
  it("registers the dispatch, execute and budget-reset jobs", () => {
    const ids = jobDefinitions.map((definition) => definition.id);
    expect(ids).toContain("trustpay_risk_agent_dispatch");
    expect(ids).toContain("trustpay_risk_action_execute");
    expect(ids).toContain("trustpay_risk_budget_reset");
  });

  it("dispatches pending agent turns with a default batch of 20", async () => {
    const result = await jobHandlers.trustpay_risk_agent_dispatch(context());
    expect(dispatchCalls).toEqual([{ limit: 20 }]);
    expect(result).toEqual({ claimed: 1, dispatched: 1, cancelled: 0, skipped: 0, failed: 0 });
  });

  it("bounds the dispatch batch: payload values apply up to 100", async () => {
    await jobHandlers.trustpay_risk_agent_dispatch(context({ limit: 37 }));
    await jobHandlers.trustpay_risk_agent_dispatch(context({ limit: 500 }));
    await jobHandlers.trustpay_risk_agent_dispatch(context({ limit: 2.5 }));
    await jobHandlers.trustpay_risk_agent_dispatch(context({ limit: 0 }));
    expect(dispatchCalls).toEqual([{ limit: 37 }, { limit: 100 }, { limit: 20 }, { limit: 20 }]);
  });

  it("does not dispatch when the job signal is aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      jobHandlers.trustpay_risk_agent_dispatch(context({}, controller.signal)),
    ).rejects.toThrow("Job execution was cancelled");
    expect(dispatchCalls).toEqual([]);
  });

  it("executes approved actions with the same bounded batch", async () => {
    await jobHandlers.trustpay_risk_action_execute(context());
    await jobHandlers.trustpay_risk_action_execute(context({ limit: 250 }));
    expect(executeCalls).toEqual([{ limit: 20 }, { limit: 100 }]);
  });

  it("resets the daily budget with a compare-and-set on the observed version", async () => {
    const result = await jobHandlers.trustpay_risk_budget_reset(context());
    expect(getStateCalls).toHaveLength(1);
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0]).toEqual({
      actor: { userId: "system:jobs", role: "superAdmin" },
      expectedVersion: 7,
      patch: { spentTodayMinor: 0 },
      reason: "scheduled daily budget reset",
    });
    expect(result).toEqual({ reset: true, version: 8, spentTodayMinor: 0 });
  });

  it("reports a version conflict instead of retrying blindly", async () => {
    updateStateError = new RiskAgentError("RISK_ACTION_STALE", "Control state changed");
    const result = await jobHandlers.trustpay_risk_budget_reset(context());
    expect(result).toEqual({ reset: false, reason: "version_conflict" });
    expect(updateCalls).toHaveLength(1);
  });

  it("rethrows non-conflict failures", async () => {
    updateStateError = new Error("database unavailable");
    await expect(jobHandlers.trustpay_risk_budget_reset(context())).rejects.toThrow(
      "database unavailable",
    );
  });
});
