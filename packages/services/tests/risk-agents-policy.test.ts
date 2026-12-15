import { describe, expect, it } from "bun:test";
import {
  RISK_ACTION_TYPES,
  RISK_NEXT_ACTION_KINDS,
  type RiskActionDefinition,
  type RiskApprover,
  type RiskApproverRole,
  type RiskControlState,
} from "../src/risk/agents/contracts";
import {
  RISK_ACTION_DEFINITIONS,
  actionRequiresRevalidation,
  budgetExceeded,
  canAgentProposeAction,
  nextActionPriority,
  requiresFourEyes,
  shouldDispatchTier2,
  tier2Address,
  tier2QueueAddress,
  tier3Address,
  type Tier2DispatchInput,
} from "../src/risk/agents/policy";
import {
  RiskAgentStateError,
  assertActionTransition,
  assertRunTransition,
  canRevokeAction,
  canTransitionAction,
  canTransitionRun,
  isActiveRunStatus,
  isTerminalActionStatus,
} from "../src/risk/agents/state";

function control(overrides: Partial<RiskControlState> = {}): RiskControlState {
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
    updatedAt: new Date("2026-12-15T00:00:00Z"),
    reason: null,
    ...overrides,
  };
}

function gate(overrides: Partial<Tier2DispatchInput> = {}): boolean {
  return shouldDispatchTier2({
    action: "hold",
    queueStatus: "pending",
    caseStatus: "open",
    control: control(),
    ...overrides,
  });
}

function who(userId: string, role: RiskApproverRole): RiskApprover {
  return { userId, role };
}

describe("Tier 2 dispatch gate", () => {
  it("dispatches only for hold and review", () => {
    expect(gate({ action: "hold" })).toBe(true);
    expect(gate({ action: "review" })).toBe(true);
    expect(gate({ action: "approve" })).toBe(false);
    expect(gate({ action: "challenge" })).toBe(false);
    expect(gate({ action: "block" })).toBe(false);
  });

  it("requires a pending queue item", () => {
    expect(gate({ queueStatus: "pending" })).toBe(true);
    for (const queueStatus of ["in_review", "decided", "escalated", "expired"] as const) {
      expect(gate({ queueStatus })).toBe(false);
    }
  });

  it("rejects a closed case but keeps every open case status", () => {
    expect(gate({ caseStatus: "closed" })).toBe(false);
    for (const caseStatus of ["open", "in_review", "escalated"] as const) {
      expect(gate({ caseStatus })).toBe(true);
    }
  });

  it("fails closed when the master or Tier 2 switch is off", () => {
    expect(gate({ control: control({ agentsEnabled: false }) })).toBe(false);
    expect(gate({ control: control({ tier2Enabled: false }) })).toBe(false);
  });

  it("does not gate on auto-dispatch: manual investigation stays possible", () => {
    expect(gate({ control: control({ autoDispatchEnabled: false }) })).toBe(true);
  });
});

describe("continuation addresses", () => {
  it("is stable for the same snapshot and changes with the version", () => {
    const snapshot = { caseKey: "case_abc", caseVersion: "sha256:aaa" };
    expect(tier2Address(snapshot)).toBe("risk-case:case_abc:sha256:aaa");
    expect(tier2Address({ ...snapshot })).toBe(tier2Address(snapshot));
    expect(tier2Address({ ...snapshot, caseVersion: "sha256:bbb" })).not.toBe(
      tier2Address(snapshot),
    );
  });

  it("normalizes surrounding whitespace", () => {
    expect(tier2Address({ caseKey: " case_abc ", caseVersion: " v3 " })).toBe(
      "risk-case:case_abc:v3",
    );
  });

  it("falls back to the queue address before a case exists", () => {
    expect(tier2QueueAddress({ queueId: "queue_1", queueVersion: "7" })).toBe(
      "risk-case:queue:queue_1:7",
    );
  });

  it("builds the sweep address from scope and normalized window", () => {
    const window = {
      scopeHash: "scope_abc",
      windowStart: "2026-12-01T00:00:00.000Z",
      windowEnd: "2026-12-08T00:00:00.000Z",
    };
    const expected = "risk-sweep:scope_abc:2026-12-01T00:00:00.000Z:2026-12-08T00:00:00.000Z";
    expect(tier3Address(window)).toBe(expected);
    expect(
      tier3Address({
        scopeHash: "scope_abc",
        windowStart: new Date("2026-12-01T00:00:00Z"),
        windowEnd: new Date("2026-12-08T00:00:00Z"),
      }),
    ).toBe(expected);
  });

  it("rejects empty address components", () => {
    expect(() => tier2Address({ caseKey: "", caseVersion: "v3" })).toThrow(RangeError);
    expect(() => tier2QueueAddress({ queueId: "queue_1", queueVersion: " " })).toThrow(RangeError);
    expect(() =>
      tier3Address({ scopeHash: "scope", windowStart: "", windowEnd: "2026-12-08" }),
    ).toThrow(RangeError);
  });
});

describe("four-eyes approval", () => {
  const base = {
    proposerType: "human" as const,
    approverId: "user_a",
    otherApprovers: [] as readonly RiskApprover[],
  };

  it("never requires four eyes for low risk", () => {
    expect(requiresFourEyes({ ...base, riskLevel: "low", approverRole: "analyst" })).toBe(false);
    expect(
      requiresFourEyes({
        ...base,
        riskLevel: "low",
        proposerType: "agent",
        approverRole: "analyst",
      }),
    ).toBe(false);
  });

  it("medium needs a different human", () => {
    expect(requiresFourEyes({ ...base, riskLevel: "medium", approverRole: "analyst" })).toBe(true);
    expect(
      requiresFourEyes({
        ...base,
        riskLevel: "medium",
        approverRole: "analyst",
        otherApprovers: [who("user_b", "analyst")],
      }),
    ).toBe(false);
  });

  it("rejects the same actor as the second eye", () => {
    expect(
      requiresFourEyes({
        ...base,
        riskLevel: "medium",
        approverRole: "analyst",
        otherApprovers: [who("user_a", "analyst")],
      }),
    ).toBe(true);
    expect(
      requiresFourEyes({
        ...base,
        riskLevel: "critical",
        approverId: "user_super",
        approverRole: "superAdmin",
        otherApprovers: [who("user_super", "superAdmin")],
      }),
    ).toBe(true);
  });

  it("rejects a proposer acting as an approver", () => {
    expect(
      requiresFourEyes({
        ...base,
        proposerId: "user_a",
        riskLevel: "medium",
        approverRole: "analyst",
        otherApprovers: [who("user_b", "analyst")],
      }),
    ).toBe(true);
    expect(
      requiresFourEyes({
        ...base,
        proposerId: "user_c",
        riskLevel: "medium",
        approverRole: "analyst",
        otherApprovers: [who("user_c", "analyst")],
      }),
    ).toBe(true);
  });

  it("high needs a different admin or superAdmin", () => {
    expect(requiresFourEyes({ ...base, riskLevel: "high", approverRole: "admin" })).toBe(true);
    expect(
      requiresFourEyes({
        ...base,
        riskLevel: "high",
        approverRole: "admin",
        otherApprovers: [who("user_b", "admin")],
      }),
    ).toBe(false);
    expect(
      requiresFourEyes({
        ...base,
        riskLevel: "high",
        approverRole: "admin",
        otherApprovers: [who("user_b", "superAdmin")],
      }),
    ).toBe(false);
    expect(
      requiresFourEyes({
        ...base,
        riskLevel: "high",
        approverRole: "admin",
        otherApprovers: [who("user_b", "analyst")],
      }),
    ).toBe(true);
    expect(
      requiresFourEyes({
        ...base,
        riskLevel: "high",
        approverRole: "analyst",
        otherApprovers: [who("user_b", "admin")],
      }),
    ).toBe(true);
  });

  it("critical needs both a superAdmin and an admin, as different humans", () => {
    expect(
      requiresFourEyes({
        ...base,
        riskLevel: "critical",
        approverId: "user_super",
        approverRole: "superAdmin",
        otherApprovers: [who("user_admin", "admin")],
      }),
    ).toBe(false);
    expect(
      requiresFourEyes({
        ...base,
        riskLevel: "critical",
        approverId: "user_admin",
        approverRole: "admin",
        otherApprovers: [who("user_super", "superAdmin")],
      }),
    ).toBe(false);
    expect(
      requiresFourEyes({
        ...base,
        riskLevel: "critical",
        approverId: "user_super",
        approverRole: "superAdmin",
        otherApprovers: [who("user_super2", "superAdmin")],
      }),
    ).toBe(true);
    expect(
      requiresFourEyes({
        ...base,
        riskLevel: "critical",
        approverId: "user_admin",
        approverRole: "admin",
        otherApprovers: [who("user_admin2", "admin")],
      }),
    ).toBe(true);
  });
});

describe("agent action allowlist", () => {
  it("allows v1 Tier 2 proposals and blocks Tier 3-only actions", () => {
    expect(
      canAgentProposeAction({
        definition: RISK_ACTION_DEFINITIONS.assign_case,
        tier: "tier2",
        control: control(),
      }),
    ).toBe(true);
    expect(
      canAgentProposeAction({
        definition: RISK_ACTION_DEFINITIONS.create_case,
        tier: "tier3",
        control: control(),
      }),
    ).toBe(true);
    expect(
      canAgentProposeAction({
        definition: RISK_ACTION_DEFINITIONS.create_case,
        tier: "tier2",
        control: control(),
      }),
    ).toBe(false);
  });

  it("never lets an agent propose a high or critical action", () => {
    const high: RiskActionDefinition = {
      ...RISK_ACTION_DEFINITIONS.assign_case,
      riskLevel: "high",
    };
    const critical: RiskActionDefinition = {
      ...RISK_ACTION_DEFINITIONS.assign_case,
      riskLevel: "critical",
    };
    expect(canAgentProposeAction({ definition: high, tier: "tier2", control: control() })).toBe(
      false,
    );
    expect(canAgentProposeAction({ definition: critical, tier: "tier2", control: control() })).toBe(
      false,
    );
    expect(
      canAgentProposeAction({
        definition: RISK_ACTION_DEFINITIONS.unlock_account,
        tier: "tier2",
        control: control(),
      }),
    ).toBe(false);
  });

  it("honors agentAllowed on the definition", () => {
    const disallowed: RiskActionDefinition = {
      ...RISK_ACTION_DEFINITIONS.assign_case,
      agentAllowed: false,
    };
    expect(
      canAgentProposeAction({ definition: disallowed, tier: "tier2", control: control() }),
    ).toBe(false);
  });

  it("fails closed when a control switch is off", () => {
    const definition = RISK_ACTION_DEFINITIONS.assign_case;
    expect(
      canAgentProposeAction({
        definition,
        tier: "tier2",
        control: control({ agentsEnabled: false }),
      }),
    ).toBe(false);
    expect(
      canAgentProposeAction({
        definition,
        tier: "tier2",
        control: control({ tier2Enabled: false }),
      }),
    ).toBe(false);
    expect(
      canAgentProposeAction({
        definition,
        tier: "tier2",
        control: control({ actionsEnabled: false }),
      }),
    ).toBe(false);
    expect(
      canAgentProposeAction({
        definition: RISK_ACTION_DEFINITIONS.create_case,
        tier: "tier3",
        control: control({ tier3Enabled: false }),
      }),
    ).toBe(false);
  });

  it("keeps the registry complete and money movement human-only", () => {
    for (const type of RISK_ACTION_TYPES) {
      const definition = RISK_ACTION_DEFINITIONS[type];
      expect(definition.type).toBe(type);
      expect(definition.targetTypes.length).toBeGreaterThan(0);
    }
    for (const type of [
      "capture_hold",
      "refund",
      "payout",
      "change_role",
      "delete_user",
    ] as const) {
      expect(RISK_ACTION_DEFINITIONS[type].agentAllowed).toBe(false);
      expect(RISK_ACTION_DEFINITIONS[type].riskLevel).toBe("critical");
    }
  });
});

describe("action registry approval requirements", () => {
  it("declares the role and four-eyes requirements consumed by the service", () => {
    expect(RISK_ACTION_DEFINITIONS.release_hold.approval).toEqual({
      role: "admin",
      fourEyes: true,
    });
    expect(RISK_ACTION_DEFINITIONS.pause_mandate.approval).toEqual({
      role: "analyst",
      fourEyes: true,
    });
    expect(RISK_ACTION_DEFINITIONS.assign_case.approval).toEqual({
      role: "analyst",
      fourEyes: false,
    });
    expect(RISK_ACTION_DEFINITIONS.capture_hold.approval).toEqual({
      role: "superAdmin",
      fourEyes: true,
    });
  });
});

describe("run budgets", () => {
  const budget = {
    maxSteps: 20,
    maxToolCalls: 15,
    maxTokens: 60_000,
    maxWallClockMs: 300_000,
    maxCostMinor: 50,
  };
  const usage = { steps: 0, toolCalls: 0, tokens: 0, costMinor: 0, elapsedMs: 0 };

  it("passes while every counter is below its limit", () => {
    expect(budgetExceeded({ budget, usage })).toEqual({ exceeded: false, reason: null });
  });

  it("stops at each limit, including exactly at it", () => {
    expect(budgetExceeded({ budget, usage: { ...usage, steps: 20 } }).reason).toBe("steps");
    expect(budgetExceeded({ budget, usage: { ...usage, toolCalls: 15 } }).reason).toBe(
      "tool_calls",
    );
    expect(budgetExceeded({ budget, usage: { ...usage, tokens: 60_000 } }).reason).toBe("tokens");
    expect(budgetExceeded({ budget, usage: { ...usage, costMinor: 50 } }).reason).toBe("cost");
    expect(budgetExceeded({ budget, usage: { ...usage, elapsedMs: 300_000 } }).reason).toBe(
      "wall_clock",
    );
  });

  it("reports the first exhausted counter in a fixed precedence", () => {
    expect(
      budgetExceeded({ budget, usage: { ...usage, steps: 20, toolCalls: 15, tokens: 60_000 } })
        .reason,
    ).toBe("steps");
    expect(
      budgetExceeded({ budget, usage: { ...usage, toolCalls: 15, costMinor: 50, elapsedMs: 1 } })
        .reason,
    ).toBe("tool_calls");
    expect(
      budgetExceeded({ budget, usage: { ...usage, costMinor: 50, elapsedMs: 300_000 } }).reason,
    ).toBe("cost");
  });
});

describe("action revalidation", () => {
  const now = new Date("2026-12-15T10:00:00Z");
  const future = new Date("2026-12-16T10:00:00Z");
  const past = new Date("2026-12-14T10:00:00Z");
  const base = { payloadHash: "hash_a", currentPayloadHash: "hash_a", expiresAt: future, now };

  it("passes approved and executing actions with an unchanged payload", () => {
    expect(actionRequiresRevalidation({ ...base, status: "approved" })).toBe("ok");
    expect(actionRequiresRevalidation({ ...base, status: "executing" })).toBe("ok");
    expect(actionRequiresRevalidation({ ...base, status: "approved", expiresAt: null })).toBe("ok");
  });

  it("rejects anything that is not approved or executing", () => {
    for (const status of [
      "proposed",
      "denied",
      "executed",
      "failed",
      "revoked",
      "expired",
    ] as const) {
      expect(actionRequiresRevalidation({ ...base, status })).toBe("not_approved");
    }
  });

  it("detects a changed payload as stale", () => {
    expect(
      actionRequiresRevalidation({ ...base, status: "approved", currentPayloadHash: "hash_b" }),
    ).toBe("stale");
  });

  it("detects expiry at the boundary and keeps stale first", () => {
    expect(actionRequiresRevalidation({ ...base, status: "approved", expiresAt: now })).toBe(
      "expired",
    );
    expect(actionRequiresRevalidation({ ...base, status: "approved", expiresAt: past })).toBe(
      "expired",
    );
    expect(
      actionRequiresRevalidation({
        ...base,
        status: "approved",
        currentPayloadHash: "hash_b",
        expiresAt: past,
      }),
    ).toBe("stale");
  });
});

describe("next action priority", () => {
  it("orders every kind deterministically from most to least urgent", () => {
    const priorities = RISK_NEXT_ACTION_KINDS.map(nextActionPriority);
    expect(new Set(priorities).size).toBe(RISK_NEXT_ACTION_KINDS.length);
    expect(priorities).toEqual([...priorities].sort((a, b) => a - b));
    expect(nextActionPriority("approval")).toBeLessThan(nextActionPriority("sla_overdue"));
    expect(nextActionPriority("sla_overdue")).toBeLessThan(nextActionPriority("sla_near"));
    expect(nextActionPriority("sla_near")).toBeLessThan(nextActionPriority("failed_run"));
    expect(nextActionPriority("failed_run")).toBeLessThan(nextActionPriority("high_risk_case"));
    expect(nextActionPriority("high_risk_case")).toBeLessThan(nextActionPriority("stale_control"));
    expect(nextActionPriority("stale_control")).toBeLessThan(nextActionPriority("drift_alert"));
  });
});

describe("run state machine", () => {
  it("accepts the documented path", () => {
    expect(canTransitionRun("queued", "dispatching")).toBe(true);
    expect(canTransitionRun("dispatching", "running")).toBe(true);
    expect(canTransitionRun("running", "waiting_approval")).toBe(true);
    expect(canTransitionRun("waiting_approval", "completed")).toBe(true);
    expect(canTransitionRun("running", "completed")).toBe(true);
    expect(canTransitionRun("running", "failed")).toBe(true);
    expect(canTransitionRun("running", "cancelled")).toBe(true);
    expect(canTransitionRun("queued", "expired")).toBe(true);
  });

  it("rejects skipped and resurrected transitions", () => {
    expect(canTransitionRun("queued", "running")).toBe(false);
    expect(canTransitionRun("queued", "completed")).toBe(false);
    expect(canTransitionRun("completed", "running")).toBe(false);
    expect(canTransitionRun("cancelled", "queued")).toBe(false);
    expect(canTransitionRun("failed", "expired")).toBe(false);
    expect(canTransitionRun("expired", "dispatching")).toBe(false);
  });

  it("throws a typed error for an illegal transition", () => {
    expect(() => assertRunTransition("queued", "running")).toThrow(RiskAgentStateError);
    try {
      assertRunTransition("queued", "running");
    } catch (error) {
      expect(error).toBeInstanceOf(RiskAgentStateError);
      expect((error as RiskAgentStateError).code).toBe("RUN_TRANSITION_INVALID");
      expect((error as RiskAgentStateError).from).toBe("queued");
      expect((error as RiskAgentStateError).to).toBe("running");
    }
    expect(() => assertRunTransition("queued", "dispatching")).not.toThrow();
  });

  it("classifies active statuses", () => {
    for (const status of ["queued", "dispatching", "running", "waiting_approval"] as const) {
      expect(isActiveRunStatus(status)).toBe(true);
    }
    for (const status of ["completed", "failed", "cancelled", "expired"] as const) {
      expect(isActiveRunStatus(status)).toBe(false);
    }
  });
});

describe("action state machine", () => {
  it("accepts the documented path", () => {
    expect(canTransitionAction("proposed", "approved")).toBe(true);
    expect(canTransitionAction("proposed", "denied")).toBe(true);
    expect(canTransitionAction("approved", "executing")).toBe(true);
    expect(canTransitionAction("executing", "executed")).toBe(true);
    expect(canTransitionAction("executing", "failed")).toBe(true);
    expect(canTransitionAction("executing", "superseded")).toBe(true);
    expect(canTransitionAction("executed", "revoked")).toBe(true);
    expect(canTransitionAction("approved", "expired")).toBe(true);
  });

  it("rejects out-of-order and terminal transitions", () => {
    expect(canTransitionAction("proposed", "executed")).toBe(false);
    expect(canTransitionAction("executing", "approved")).toBe(false);
    expect(canTransitionAction("executed", "approved")).toBe(false);
    expect(canTransitionAction("denied", "approved")).toBe(false);
    expect(canTransitionAction("revoked", "executed")).toBe(false);
    expect(canTransitionAction("expired", "proposed")).toBe(false);
  });

  it("throws a typed error for an illegal transition", () => {
    expect(() => assertActionTransition("proposed", "executed")).toThrow(RiskAgentStateError);
    try {
      assertActionTransition("proposed", "executed");
    } catch (error) {
      expect((error as RiskAgentStateError).code).toBe("ACTION_TRANSITION_INVALID");
    }
    expect(() => assertActionTransition("proposed", "approved")).not.toThrow();
  });

  it("classifies terminal statuses without treating executed as terminal", () => {
    expect(isTerminalActionStatus("executed")).toBe(false);
    for (const status of ["denied", "failed", "revoked", "expired", "superseded"] as const) {
      expect(isTerminalActionStatus(status)).toBe(true);
    }
    for (const status of ["proposed", "approved", "executing"] as const) {
      expect(isTerminalActionStatus(status)).toBe(false);
    }
  });

  it("classifies revocation by state and reversibility", () => {
    expect(canRevokeAction({ status: "proposed", reversibility: "irreversible" })).toBe(true);
    expect(canRevokeAction({ status: "approved", reversibility: "irreversible" })).toBe(true);
    expect(canRevokeAction({ status: "executing", reversibility: "irreversible" })).toBe(true);
    expect(canRevokeAction({ status: "executed", reversibility: "reversible" })).toBe(true);
    expect(canRevokeAction({ status: "executed", reversibility: "compensable" })).toBe(true);
    expect(canRevokeAction({ status: "executed", reversibility: "irreversible" })).toBe(false);
    expect(canRevokeAction({ status: "denied", reversibility: "reversible" })).toBe(false);
    expect(canRevokeAction({ status: "revoked", reversibility: "reversible" })).toBe(false);
    expect(canRevokeAction({ status: "expired", reversibility: "compensable" })).toBe(false);
  });
});
