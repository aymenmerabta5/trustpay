import { describe, expect, it } from "bun:test";
import {
  CircuitBreaker,
  LatencyTracker,
  SlidingWindowRateLimiter,
  chooseDegradationMode,
  createRiskFailsafeRuntime,
  getRiskFailsafeRuntime,
  idempotencyKey,
  percentile,
  resetRiskFailsafeRuntime,
  stableHoldKey,
  withAsyncLatencyBudget,
  withLatencyBudget,
  type DegradationInput,
  type ScoringMode,
} from "../src/risk/failsafe/failsafe";
import {
  evaluateRuleLifecycle,
  evaluateRuleSet,
  guardRuleSet,
  ruleSetContentHash,
  type RuleSetMember,
  type RuleStatus,
  type RuleVersion,
} from "../src/risk/failsafe/rules-lifecycle";
import {
  DEFAULT_RULE_GOVERNANCE,
  defaultRuleSetMembers,
  orphanGovernanceCodes,
  ungovernedDefaultRuleCodes,
} from "../src/risk/failsafe/rule-registry";
import { DEFAULT_RISK_RULES } from "../src/risk/pure";

describe("withLatencyBudget", () => {
  it("returns fn's value with mode full when the work completes in budget", () => {
    const outcome = withLatencyBudget(() => "scored", {
      budgetMs: 100,
      onTimeout: () => "fallback",
      now: () => 1_000,
    });
    expect(outcome).toEqual({
      value: "scored",
      mode: "full",
      degraded: false,
      elapsedMs: 0,
      timedOut: false,
    });
  });

  it("returns onTimeout with timedOut and fail_closed when the injected clock exceeds the budget", () => {
    let tick = 0;
    const now = () => {
      const value = tick;
      tick += 150;
      return value;
    };
    const outcome = withLatencyBudget(() => "late", {
      budgetMs: 100,
      onTimeout: () => "declined",
      now,
    });
    expect(outcome).toEqual({
      value: "declined",
      mode: "fail_closed",
      degraded: true,
      elapsedMs: 150,
      timedOut: true,
    });
  });

  it("honours timeoutMode for the degraded outcome", () => {
    let tick = 0;
    const now = () => {
      const value = tick;
      tick += 200;
      return value;
    };
    const outcome = withLatencyBudget(() => "late", {
      budgetMs: 10,
      onTimeout: () => "rules",
      now,
      timeoutMode: "rules_only",
    });
    expect(outcome.mode).toBe("rules_only");
    expect(outcome.degraded).toBe(true);
    expect(outcome.timedOut).toBe(true);
  });

  it("does not time out when elapsed equals the budget exactly", () => {
    let tick = 0;
    const now = () => {
      const value = tick;
      tick += 100;
      return value;
    };
    const outcome = withLatencyBudget(() => "on-time", {
      budgetMs: 100,
      onTimeout: () => "fallback",
      now,
    });
    expect(outcome.timedOut).toBe(false);
    expect(outcome.mode).toBe("full");
    expect(outcome.value).toBe("on-time");
  });

  it("degrades on a thrown error without reporting a timeout when catchErrors is set", () => {
    const outcome = withLatencyBudget(
      () => {
        throw new Error("model exploded");
      },
      { budgetMs: 100, onTimeout: () => "declined", now: () => 0, catchErrors: true },
    );
    expect(outcome).toEqual({
      value: "declined",
      mode: "fail_closed",
      degraded: true,
      elapsedMs: 0,
      timedOut: false,
    });
  });

  it("rethrows fn errors by default instead of masking them as a timeout", () => {
    expect(() =>
      withLatencyBudget(
        () => {
          throw new Error("model exploded");
        },
        { budgetMs: 100, onTimeout: () => "declined", now: () => 0 },
      ),
    ).toThrow("model exploded");
  });

  it("rejects a thenable because the budget cannot measure async work", () => {
    expect(() =>
      withLatencyBudget(() => Promise.resolve("late"), {
        budgetMs: 100,
        onTimeout: () => "fallback",
        now: () => 0,
      }),
    ).toThrow(TypeError);
    expect(() =>
      withLatencyBudget(() => Promise.resolve("late"), {
        budgetMs: 100,
        onTimeout: () => "fallback",
        now: () => 0,
      }),
    ).toThrow("withLatencyBudget is synchronous; await the work before calling it");
  });

  it("rejects a negative or non-finite budget", () => {
    expect(() => withLatencyBudget(() => 1, { budgetMs: -1, onTimeout: () => 0 })).toThrow(
      RangeError,
    );
    expect(() => withLatencyBudget(() => 1, { budgetMs: Number.NaN, onTimeout: () => 0 })).toThrow(
      RangeError,
    );
  });
});

describe("CircuitBreaker", () => {
  it("walks closed -> open -> half_open -> closed with an injected clock", () => {
    let clock = 0;
    const breaker = new CircuitBreaker({
      failureThreshold: 3,
      cooldownMs: 1_000,
      now: () => clock,
    });

    expect(breaker.state()).toBe("closed");
    expect(breaker.allow()).toBe(true);

    breaker.recordFailure();
    breaker.recordFailure();
    expect(breaker.state()).toBe("closed");
    expect(breaker.allow()).toBe(true);

    breaker.recordFailure();
    expect(breaker.state()).toBe("open");
    expect(breaker.allow()).toBe(false);

    clock += 999;
    expect(breaker.state()).toBe("open");
    expect(breaker.allow()).toBe(false);

    clock += 1;
    expect(breaker.state()).toBe("half_open");
    expect(breaker.allow()).toBe(true);
    // Only one trial is allowed while half_open.
    expect(breaker.allow()).toBe(false);

    breaker.recordSuccess();
    expect(breaker.state()).toBe("closed");
    expect(breaker.allow()).toBe(true);
  });

  it("reopens with a fresh cooldown when the half-open trial fails", () => {
    let clock = 0;
    const breaker = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 500, now: () => clock });

    breaker.recordFailure();
    expect(breaker.allow()).toBe(false);

    clock += 500;
    expect(breaker.allow()).toBe(true);
    breaker.recordFailure();
    expect(breaker.state()).toBe("open");

    clock += 499;
    expect(breaker.allow()).toBe(false);
    clock += 1;
    expect(breaker.allow()).toBe(true);
  });

  it("ignores a late success while open so it cannot defeat the breaker", () => {
    let clock = 0;
    const breaker = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 500, now: () => clock });
    breaker.recordFailure();
    expect(breaker.state()).toBe("open");

    // A call that started before the breaker opened completes successfully.
    breaker.recordSuccess();
    expect(breaker.state()).toBe("open");
    expect(breaker.allow()).toBe(false);

    clock += 500;
    expect(breaker.state()).toBe("half_open");
    // A success without a claimed trial must not close the breaker either.
    breaker.recordSuccess();
    expect(breaker.state()).toBe("half_open");

    expect(breaker.allow()).toBe(true);
    breaker.recordSuccess();
    expect(breaker.state()).toBe("closed");
  });

  it("counts consecutive failures only: a success resets the counter", () => {
    let clock = 0;
    const breaker = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 100, now: () => clock });
    breaker.recordFailure();
    breaker.recordSuccess();
    breaker.recordFailure();
    expect(breaker.state()).toBe("closed");
    breaker.recordFailure();
    expect(breaker.state()).toBe("open");
  });

  it("validates its options", () => {
    expect(() => new CircuitBreaker({ failureThreshold: 0, cooldownMs: 100 })).toThrow(RangeError);
    expect(() => new CircuitBreaker({ failureThreshold: 1.5, cooldownMs: 100 })).toThrow(
      RangeError,
    );
    expect(() => new CircuitBreaker({ failureThreshold: 1, cooldownMs: -1 })).toThrow(RangeError);
  });
});

describe("chooseDegradationMode", () => {
  const healthy: DegradationInput = {
    amountDzd: 10_000,
    modelHealthy: true,
    rulesHealthy: true,
    breakerOpen: false,
  };

  const cases: Array<{
    label: string;
    input: DegradationInput;
    mode: ScoringMode;
    cap: number | null;
  }> = [
    { label: "everything healthy to full", input: healthy, mode: "full", cap: null },
    {
      label: "model unhealthy to bounded rules_only",
      input: { ...healthy, modelHealthy: false },
      mode: "rules_only",
      cap: 50_000,
    },
    {
      label: "open breaker to bounded rules_only",
      input: { ...healthy, breakerOpen: true },
      mode: "rules_only",
      cap: 50_000,
    },
    {
      label: "model unhealthy and breaker open to rules_only",
      input: { ...healthy, modelHealthy: false, breakerOpen: true },
      mode: "rules_only",
      cap: 50_000,
    },
    {
      label: "rules unhealthy to fail_closed",
      input: { ...healthy, rulesHealthy: false },
      mode: "fail_closed",
      cap: 200_000,
    },
    {
      label: "rules unhealthy wins over model and breaker",
      input: { ...healthy, rulesHealthy: false, modelHealthy: false, breakerOpen: true },
      mode: "fail_closed",
      cap: 200_000,
    },
  ];

  for (const testCase of cases) {
    it(testCase.label, () => {
      const decision = chooseDegradationMode(testCase.input);
      expect(decision.mode).toBe(testCase.mode);
      expect(decision.amountCapDzd).toBe(testCase.cap);
      expect(decision.reason.length).toBeGreaterThan(0);
    });
  }

  it("applies policy caps", () => {
    const rulesOnly = chooseDegradationMode(
      { ...healthy, modelHealthy: false },
      { rulesOnlyAmountCapDzd: 10_000, failClosedAmountDzd: 300_000 },
    );
    expect(rulesOnly.amountCapDzd).toBe(10_000);
    expect(rulesOnly.reason).toContain("10000");

    const failClosed = chooseDegradationMode(
      { ...healthy, rulesHealthy: false },
      { failClosedAmountDzd: 300_000 },
    );
    expect(failClosed.amountCapDzd).toBe(300_000);
    expect(failClosed.reason).toContain("300000");
  });

  it("escalates a rules-only amount above the cap to fail_closed", () => {
    const below = chooseDegradationMode({ ...healthy, amountDzd: 49_999, modelHealthy: false });
    expect(below.mode).toBe("rules_only");
    expect(below.amountCapDzd).toBe(50_000);

    const atCap = chooseDegradationMode({ ...healthy, amountDzd: 50_000, breakerOpen: true });
    expect(atCap.mode).toBe("rules_only");
    expect(atCap.amountCapDzd).toBe(50_000);

    const above = chooseDegradationMode({ ...healthy, amountDzd: 50_001, modelHealthy: false });
    expect(above.mode).toBe("fail_closed");
    expect(above.amountCapDzd).toBe(200_000);
    expect(above.reason).toContain("rules-only cap");
    expect(above.reason).toContain("within the 200000 DZD review ceiling");

    const aboveCeiling = chooseDegradationMode({
      ...healthy,
      amountDzd: 250_000,
      breakerOpen: true,
    });
    expect(aboveCeiling.mode).toBe("fail_closed");
    expect(aboveCeiling.reason).toContain("hard decline");
  });

  it("marks amounts above the fail-closed ceiling as a hard decline", () => {
    const decision = chooseDegradationMode({ ...healthy, amountDzd: 250_000, rulesHealthy: false });
    expect(decision.mode).toBe("fail_closed");
    expect(decision.reason).toContain("hard decline");
  });

  it("rejects invalid amounts and caps", () => {
    expect(() => chooseDegradationMode({ ...healthy, amountDzd: -1 })).toThrow(RangeError);
    expect(() => chooseDegradationMode({ ...healthy, amountDzd: Number.NaN })).toThrow(RangeError);
    expect(() => chooseDegradationMode(healthy, { rulesOnlyAmountCapDzd: -5 })).toThrow(RangeError);
  });
});

describe("idempotencyKey", () => {
  const occurredAt = new Date("2026-03-01T10:15:30.000Z");
  const base = { subjectId: "payer_123", amountMinor: 12_500, occurredAt };

  it("is stable across Date and equivalent ISO-8601 representations", () => {
    const key = idempotencyKey(base);
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(idempotencyKey({ ...base, occurredAt: "2026-03-01T10:15:30.000Z" })).toBe(key);
    expect(idempotencyKey({ ...base, occurredAt: "2026-03-01T10:15:30Z" })).toBe(key);
    expect(idempotencyKey({ ...base, occurredAt: "2026-03-01T11:15:30+01:00" })).toBe(key);
    // A zone-less ISO string is read as UTC, never as host-local time.
    expect(idempotencyKey({ ...base, occurredAt: "2026-03-01T10:15:30" })).toBe(key);
  });

  it("changes with every identity part", () => {
    const key = idempotencyKey(base);
    expect(idempotencyKey({ ...base, subjectId: "payer_456" })).not.toBe(key);
    expect(idempotencyKey({ ...base, amountMinor: 12_501 })).not.toBe(key);
    expect(idempotencyKey({ ...base, occurredAt: new Date("2026-03-01T10:15:31.000Z") })).not.toBe(
      key,
    );
    expect(idempotencyKey({ ...base, nonce: "retry-1" })).not.toBe(key);
    expect(idempotencyKey({ ...base, nonce: "" })).not.toBe(key);
  });

  it("rejects malformed parts", () => {
    expect(() => idempotencyKey({ ...base, subjectId: "" })).toThrow(TypeError);
    expect(() => idempotencyKey({ ...base, amountMinor: 1.5 })).toThrow(RangeError);
    expect(() => idempotencyKey({ ...base, occurredAt: "not-a-date" })).toThrow(TypeError);
  });
});

describe("evaluateRuleLifecycle", () => {
  const NOW = "2026-02-01T00:00:00.000Z";

  function rule(overrides: Partial<RuleVersion> = {}): RuleVersion {
    return {
      code: "velocity_1h",
      version: 1,
      owner: "risk@trustpay.dz",
      status: "enforced",
      createdAt: "2026-01-01T00:00:00.000Z",
      testRef: "test://risk/velocity-1h",
      backtest: { precision: 0.9, recall: 0.8, evaluatedAt: "2026-01-15T00:00:00.000Z" },
      ...overrides,
    };
  }

  it("handles every status", () => {
    const draft = evaluateRuleLifecycle(rule({ status: "draft" }), NOW);
    expect(draft).toMatchObject({ effective: "draft", enforced: false, recorded: false });

    const shadow = evaluateRuleLifecycle(rule({ status: "shadow" }), NOW);
    expect(shadow).toMatchObject({ effective: "shadow", enforced: false, recorded: true });

    const enforced = evaluateRuleLifecycle(rule(), NOW);
    expect(enforced).toMatchObject({ effective: "enforced", enforced: true, recorded: true });

    const retired = evaluateRuleLifecycle(rule({ status: "retired" }), NOW);
    expect(retired).toMatchObject({ effective: "retired", enforced: false, recorded: false });
  });

  it("accepts now as a Date as well as an ISO string", () => {
    expect(evaluateRuleLifecycle(rule(), new Date(NOW))).toEqual(
      evaluateRuleLifecycle(rule(), NOW),
    );
    // Zone-less timestamps are read as UTC, not host-local time.
    expect(evaluateRuleLifecycle(rule(), "2026-02-01T00:00:00")).toEqual(
      evaluateRuleLifecycle(rule(), NOW),
    );
  });

  it("retires expired versions at or past expiresAt and stops recording them", () => {
    const expired = evaluateRuleLifecycle(
      rule({ status: "shadow", expiresAt: "2026-01-31T23:59:59.999Z" }),
      NOW,
    );
    expect(expired).toMatchObject({ effective: "retired", enforced: false, recorded: false });
    expect(expired.reasons.join(" ")).toContain("expired");

    const boundary = evaluateRuleLifecycle(rule({ expiresAt: NOW }), NOW);
    expect(boundary.effective).toBe("retired");

    const live = evaluateRuleLifecycle(rule({ expiresAt: "2026-03-01T00:00:00.000Z" }), NOW);
    expect(live).toMatchObject({ effective: "enforced", enforced: true });
  });

  it("records but never enforces an open shadow window", () => {
    const explicit = evaluateRuleLifecycle(
      rule({ status: "shadow", shadowUntil: "2026-03-01T00:00:00.000Z" }),
      NOW,
    );
    expect(explicit).toMatchObject({ effective: "shadow", enforced: false, recorded: true });
    expect(explicit.reasons.join(" ")).toContain("shadow window open");

    const enforcedWithWindow = evaluateRuleLifecycle(
      rule({ shadowUntil: "2026-03-01T00:00:00.000Z" }),
      NOW,
    );
    expect(enforcedWithWindow).toMatchObject({
      effective: "shadow",
      enforced: false,
      recorded: true,
    });
  });

  it("enforces an enforced rule once its shadow window has closed", () => {
    const decision = evaluateRuleLifecycle(rule({ shadowUntil: "2026-01-31T00:00:00.000Z" }), NOW);
    expect(decision).toMatchObject({ effective: "enforced", enforced: true, recorded: true });
  });

  it("keeps a shadow rule in shadow after its window elapses", () => {
    const decision = evaluateRuleLifecycle(
      rule({ status: "shadow", shadowUntil: "2026-01-31T00:00:00.000Z" }),
      NOW,
    );
    expect(decision).toMatchObject({ effective: "shadow", enforced: false, recorded: true });
    expect(decision.reasons.join(" ")).toContain("awaiting promotion");
  });

  it("downgrades an enforced rule missing its test reference", () => {
    const decision = evaluateRuleLifecycle(rule({ testRef: null }), NOW);
    expect(decision).toMatchObject({ effective: "shadow", enforced: false, recorded: true });
    expect(decision.reasons.join(" ")).toContain("missing test reference");
  });

  it("downgrades an enforced rule missing backtest evidence", () => {
    const noBacktest = evaluateRuleLifecycle(rule({ backtest: null }), NOW);
    expect(noBacktest).toMatchObject({ effective: "shadow", enforced: false, recorded: true });
    expect(noBacktest.reasons.join(" ")).toContain("missing backtest evidence");

    const noMetrics = evaluateRuleLifecycle(
      rule({ backtest: { evaluatedAt: "2026-01-15T00:00:00.000Z" } }),
      NOW,
    );
    expect(noMetrics).toMatchObject({ effective: "shadow", enforced: false });
  });

  it("reports every missing promotion requirement", () => {
    const decision = evaluateRuleLifecycle(rule({ testRef: "", backtest: null }), NOW);
    expect(decision.effective).toBe("shadow");
    expect(decision.reasons).toHaveLength(2);
  });

  it("can relax the test/backtest requirements explicitly", () => {
    expect(
      evaluateRuleLifecycle(rule({ testRef: null }), NOW, { requireTest: false }),
    ).toMatchObject({ effective: "enforced", enforced: true });
    expect(
      evaluateRuleLifecycle(rule({ backtest: null }), NOW, { requireBacktest: false }),
    ).toMatchObject({ effective: "enforced", enforced: true });
  });

  it("rejects invalid rule shapes with clear errors", () => {
    expect(() => evaluateRuleLifecycle(rule({ code: "" }), NOW)).toThrow(TypeError);
    expect(() => evaluateRuleLifecycle(rule({ version: 0 }), NOW)).toThrow(RangeError);
    expect(() => evaluateRuleLifecycle(rule({ version: 1.5 }), NOW)).toThrow(RangeError);
    expect(() => evaluateRuleLifecycle(rule({ owner: "  " }), NOW)).toThrow(TypeError);
    expect(() => evaluateRuleLifecycle(rule({ status: "bogus" as RuleStatus }), NOW)).toThrow(
      TypeError,
    );
    expect(() => evaluateRuleLifecycle(rule({ createdAt: "not-a-date" }), NOW)).toThrow(TypeError);
    expect(() => evaluateRuleLifecycle(rule(), "not-a-date")).toThrow(TypeError);
    expect(() => evaluateRuleLifecycle(rule({ backtest: { precision: 1.2 } }), NOW)).toThrow(
      RangeError,
    );
  });

  it("rejects a non-object backtest instead of treating it as missing evidence", () => {
    expect(() =>
      evaluateRuleLifecycle(
        rule({ backtest: "strong" as unknown as RuleVersion["backtest"] }),
        NOW,
      ),
    ).toThrow(TypeError);
    expect(() =>
      evaluateRuleLifecycle(rule({ backtest: 42 as unknown as RuleVersion["backtest"] }), NOW),
    ).toThrow(TypeError);
  });
});

describe("percentile / LatencyTracker", () => {
  it("interpolates percentiles and validates the quantile", () => {
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(percentile([1, 2, 3, 4], 0)).toBe(1);
    expect(percentile([1, 2, 3, 4], 1)).toBe(4);
    expect(percentile([7], 0.99)).toBe(7);
    expect(Number.isNaN(percentile([], 0.5))).toBe(true);
    expect(() => percentile([1], 1.5)).toThrow(RangeError);
    expect(() => percentile([1], Number.NaN)).toThrow(RangeError);
  });

  it("keeps a bounded rolling window and evaluates the p99 budget", () => {
    const tracker = new LatencyTracker({ budgetMs: 100, capacity: 3 });
    for (const value of [10, 20, 30, 40]) tracker.record(value);
    expect(tracker.count()).toBe(3);
    expect(tracker.p50()).toBe(30);
    expect(tracker.p99()).toBeGreaterThan(39);
    expect(tracker.withinBudget()).toBe(true);
    tracker.record(1_000);
    expect(tracker.withinBudget()).toBe(false);
    tracker.reset();
    expect(tracker.count()).toBe(0);
    expect(Number.isNaN(tracker.p99())).toBe(true);
    // An empty tracker cannot breach the budget.
    expect(tracker.withinBudget()).toBe(true);
  });

  it("ignores non-finite samples and validates its options", () => {
    const tracker = new LatencyTracker({ budgetMs: 10 });
    tracker.record(Number.NaN);
    tracker.record(-1);
    tracker.record(Number.POSITIVE_INFINITY);
    expect(tracker.count()).toBe(0);
    expect(() => new LatencyTracker({ budgetMs: -1 })).toThrow(RangeError);
    expect(() => new LatencyTracker({ budgetMs: 1, capacity: 0 })).toThrow(RangeError);
  });
});

describe("withAsyncLatencyBudget", () => {
  it("returns the awaited value within budget", async () => {
    const outcome = await withAsyncLatencyBudget(async () => "scored", {
      budgetMs: 1_000,
      onTimeout: () => "fallback",
    });
    expect(outcome.value).toBe("scored");
    expect(outcome.mode).toBe("full");
    expect(outcome.degraded).toBe(false);
    expect(outcome.timedOut).toBe(false);
  });

  it("times out a slow promise and returns the degraded value", async () => {
    const outcome = await withAsyncLatencyBudget(
      () => new Promise<string>((resolve) => setTimeout(() => resolve("late"), 50)),
      { budgetMs: 5, onTimeout: () => "fallback", timeoutMode: "rules_only" },
    );
    expect(outcome.value).toBe("fallback");
    expect(outcome.mode).toBe("rules_only");
    expect(outcome.degraded).toBe(true);
    expect(outcome.timedOut).toBe(true);
  });

  it("rethrows rejections by default and degrades when catchErrors is set", async () => {
    await expect(
      withAsyncLatencyBudget(
        async () => {
          throw new Error("dependency exploded");
        },
        { budgetMs: 100, onTimeout: () => "safe" },
      ),
    ).rejects.toThrow("dependency exploded");

    const outcome = await withAsyncLatencyBudget(
      async () => {
        throw new Error("dependency exploded");
      },
      { budgetMs: 100, onTimeout: () => "safe", catchErrors: true },
    );
    expect(outcome.value).toBe("safe");
    expect(outcome.degraded).toBe(true);
    expect(outcome.timedOut).toBe(false);
  });

  it("records measured latency in the tracker", async () => {
    const tracker = new LatencyTracker({ budgetMs: 100 });
    await withAsyncLatencyBudget(async () => 1, {
      budgetMs: 100,
      onTimeout: () => 0,
      tracker,
    });
    expect(tracker.count()).toBe(1);
  });

  it("rejects an invalid budget", async () => {
    await expect(
      withAsyncLatencyBudget(async () => 1, { budgetMs: -1, onTimeout: () => 0 }),
    ).rejects.toThrow(RangeError);
  });
});

describe("rule-set lifecycle and guard", () => {
  const NOW = "2026-02-01T00:00:00.000Z";

  function member(overrides: Partial<RuleSetMember> = {}): RuleSetMember {
    return {
      code: "velocity_1h",
      version: 1,
      owner: "risk@trustpay.dz",
      status: "enforced",
      createdAt: "2026-01-01T00:00:00.000Z",
      testRef: "test://risk/velocity-1h",
      backtest: { precision: 0.9, recall: 0.8 },
      enabled: true,
      action: "hold",
      priority: 10,
      condition: { type: "velocity", windowMinutes: 10, maxCount: 10 },
      ...overrides,
    };
  }

  it("classifies enforced, shadow and excluded rules", () => {
    const result = evaluateRuleSet(
      [
        member(),
        member({ code: "shadow_rule", status: "shadow" }),
        member({ code: "disabled_rule", enabled: false }),
        member({ code: "expired_rule", expiresAt: "2026-01-15T00:00:00.000Z" }),
        member({ code: "draft_rule", status: "draft" }),
      ],
      NOW,
      { requireTest: false, requireBacktest: false },
    );
    expect(result.enforced.map((rule) => rule.code)).toEqual(["velocity_1h"]);
    expect(result.shadowed.map((rule) => rule.code)).toEqual(["shadow_rule"]);
    expect(result.excluded.map((rule) => rule.code).sort()).toEqual([
      "disabled_rule",
      "draft_rule",
      "expired_rule",
    ]);
    expect(result.status).toBe("ok");
    expect(result.reasons["disabled_rule"]?.join(" ")).toContain("disabled");
  });

  it("reports empty, all-disabled and all-shadowed sets", () => {
    expect(evaluateRuleSet([], NOW).status).toBe("empty");
    expect(evaluateRuleSet([member({ enabled: false })], NOW).status).toBe("all_disabled");
    expect(evaluateRuleSet([member({ status: "shadow" })], NOW).status).toBe("all_shadowed");
  });

  it("never lets an open shadow window enforce", () => {
    const result = evaluateRuleSet([member({ shadowUntil: "2026-03-01T00:00:00.000Z" })], NOW, {
      requireTest: false,
      requireBacktest: false,
    });
    expect(result.enforced).toHaveLength(0);
    expect(result.shadowed).toHaveLength(1);
    expect(result.status).toBe("all_shadowed");
  });

  it("guardRuleSet refuses to allow an empty or unenforced set", () => {
    expect(guardRuleSet({ configured: 0, enforced: 0 })).toEqual({
      safe: false,
      decision: "hold",
      reason: "risk_rule_set_empty",
    });
    expect(guardRuleSet({ configured: 3, enforced: 0 })).toEqual({
      safe: false,
      decision: "hold",
      reason: "risk_rule_set_no_enforced_rules",
    });
    expect(guardRuleSet({ configured: 3, enforced: 2 })).toEqual({ safe: true, reason: null });
  });

  it("ruleSetContentHash is deterministic and changes on every material edit", () => {
    const base = [member()];
    expect(ruleSetContentHash(base)).toBe(ruleSetContentHash([member()]));
    const variants = [
      member({ condition: { type: "velocity", maxCount: 2 } }),
      member({ status: "shadow" }),
      member({ enabled: false }),
      member({ version: 2 }),
      member({ action: "block" }),
      member({ priority: 99 }),
    ];
    for (const variant of variants) {
      expect(ruleSetContentHash([variant])).not.toBe(ruleSetContentHash(base));
    }
  });
});

describe("built-in rule governance registry", () => {
  it("governs every default rule with an owner, version and test reference", () => {
    expect(ungovernedDefaultRuleCodes()).toEqual([]);
    expect(orphanGovernanceCodes()).toEqual([]);
    for (const rule of DEFAULT_RISK_RULES) {
      const governance = DEFAULT_RULE_GOVERNANCE[rule.code];
      expect(governance).toBeDefined();
      expect(governance!.owner).toContain("@");
      expect(governance!.version).toBeGreaterThanOrEqual(1);
      expect(governance!.testRef).toContain("risk.test.ts");
    }
  });

  it("resolves the built-in set through the lifecycle as enforced", () => {
    const at = new Date("2026-01-01T00:00:00.000Z");
    const evaluation = evaluateRuleSet(defaultRuleSetMembers(at), at, {
      requireTest: true,
      requireBacktest: false,
    });
    expect(evaluation.status).toBe("ok");
    expect(evaluation.enforced).toHaveLength(DEFAULT_RISK_RULES.length);
    expect(evaluation.shadowed).toHaveLength(0);
  });
});

describe("risk fail-safe runtime", () => {
  it("shares breaker state across requests instead of resetting per call", async () => {
    let clock = 0;
    const runtime = createRiskFailsafeRuntime({
      latencyBudgetMs: 1_000,
      breakerFailureThreshold: 2,
      breakerCooldownMs: 1_000,
      now: () => clock,
    });
    const fail = async (): Promise<number> => {
      throw new Error("dependency down");
    };
    expect((await runtime.run("rules", fail)).ok).toBe(false);
    expect(runtime.breaker.state()).toBe("closed");
    expect((await runtime.run("rules", fail)).ok).toBe(false);
    // Two separate "requests" tripped the one shared breaker.
    expect(runtime.breaker.state()).toBe("open");

    let invoked = false;
    const rejected = await runtime.run("rules", async () => {
      invoked = true;
      return 1;
    });
    expect(invoked).toBe(false);
    expect(rejected.failureReason).toContain("circuit breaker open");

    clock += 1_000;
    const probe = await runtime.run("rules", async () => 42);
    expect(probe.ok).toBe(true);
    expect(probe.value).toBe(42);
    expect(runtime.breaker.state()).toBe("closed");
  });

  it("enforces the p99 budget and raises one breach per episode", () => {
    const breaches: number[] = [];
    const recoveries: number[] = [];
    const runtime = createRiskFailsafeRuntime({
      latencyBudgetMs: 10,
      onP99Breach: (breach) => breaches.push(breach.p99Ms),
      onP99Recovered: () => recoveries.push(1),
    });
    for (let index = 0; index < 100; index += 1) runtime.noteLatency("rules", 50);
    expect(breaches).toHaveLength(1);
    expect(runtime.snapshot().p99Breached).toBe(true);
    // Still breaching: no duplicate alert.
    runtime.noteLatency("rules", 60);
    expect(breaches).toHaveLength(1);
    // A full window of fast samples recovers the budget.
    for (let index = 0; index < 500; index += 1) runtime.noteLatency("rules", 1);
    expect(runtime.snapshot().p99Breached).toBe(false);
    expect(recoveries).toHaveLength(1);
  });

  it("records stage failures and timeouts against the shared counters", async () => {
    const runtime = createRiskFailsafeRuntime({ latencyBudgetMs: 5, breakerFailureThreshold: 10 });
    await runtime.run("signals", async () => {
      throw new Error("signals failed");
    });
    const slow = await runtime.run("signals", () => new Promise<number>(() => {}), {
      onTimeout: () => 0,
    });
    expect(slow.ok).toBe(false);
    expect(slow.timedOut).toBe(true);
    const snapshot = runtime.snapshot();
    expect(snapshot.signalFailures["signals"]).toBe(2);
    expect(snapshot.latency.count).toBeGreaterThan(0);
  });

  it("returns one process singleton until it is explicitly reset", () => {
    resetRiskFailsafeRuntime();
    const first = getRiskFailsafeRuntime({ latencyBudgetMs: 123 });
    const second = getRiskFailsafeRuntime({ latencyBudgetMs: 999 });
    expect(second).toBe(first);
    expect(second.latency.budgetMsValue()).toBe(123);
    resetRiskFailsafeRuntime();
    expect(getRiskFailsafeRuntime({ latencyBudgetMs: 50 })).not.toBe(first);
    resetRiskFailsafeRuntime();
  });

  it("applies an internal rate limit across requests", async () => {
    let clock = 0;
    const runtime = createRiskFailsafeRuntime({
      latencyBudgetMs: 1_000,
      now: () => clock,
      rateLimit: { limit: 2, windowMs: 1_000 },
    });
    expect((await runtime.run("score", async () => 1)).ok).toBe(true);
    expect((await runtime.run("score", async () => 2)).ok).toBe(true);
    const blocked = await runtime.run("score", async () => 3);
    expect(blocked.ok).toBe(false);
    expect(blocked.failureReason).toContain("rate limit");
    clock += 1_000;
    expect((await runtime.run("score", async () => 4)).ok).toBe(true);
    expect(runtime.snapshot().rateLimited).toBe(1);
    expect(runtime.snapshot().rateLimit).toEqual({ used: 1, limit: 2, windowMs: 1_000 });
  });

  it("reports every stage failure through the callback instead of swallowing it", async () => {
    const failures: string[] = [];
    const runtime = createRiskFailsafeRuntime({
      latencyBudgetMs: 5,
      breakerFailureThreshold: 10,
      onStageFailure: (failure) => failures.push(`${failure.stage}:${failure.reason}`),
    });
    await runtime.run("rules", async () => {
      throw new Error("boom");
    });
    await runtime.run("slow", () => new Promise<number>(() => {}), { onTimeout: () => 0 });
    expect(failures).toHaveLength(2);
    expect(failures[0]).toContain("rules");
    expect(failures[1]).toContain("slow");
  });
});

describe("SlidingWindowRateLimiter", () => {
  it("bounds calls in a sliding window and recovers", () => {
    let clock = 0;
    const limiter = new SlidingWindowRateLimiter({ limit: 2, windowMs: 100, now: () => clock });
    expect(limiter.tryAcquire()).toEqual({ allowed: true, retryAfterMs: 0, remaining: 1 });
    expect(limiter.tryAcquire()).toEqual({ allowed: true, retryAfterMs: 0, remaining: 0 });
    const rejected = limiter.tryAcquire();
    expect(rejected.allowed).toBe(false);
    expect(rejected.retryAfterMs).toBe(100);
    clock += 60;
    expect(limiter.tryAcquire().allowed).toBe(false);
    clock += 40;
    expect(limiter.tryAcquire().allowed).toBe(true);
  });

  it("validates its options", () => {
    expect(() => new SlidingWindowRateLimiter({ limit: 0, windowMs: 100 })).toThrow(RangeError);
    expect(() => new SlidingWindowRateLimiter({ limit: 1.5, windowMs: 100 })).toThrow(RangeError);
    expect(() => new SlidingWindowRateLimiter({ limit: 1, windowMs: 0 })).toThrow(RangeError);
  });
});

describe("stableHoldKey", () => {
  const parts = {
    subjectId: "TX-42",
    amountMinor: 12_500,
    occurredAt: new Date("2026-03-01T10:15:30.000Z"),
  };

  it("derives the same hold key for a replay of the same payment", () => {
    const key = stableHoldKey(parts);
    expect(key).toMatch(/^risk-hold-[a-f0-9]{64}$/);
    expect(stableHoldKey({ ...parts, occurredAt: "2026-03-01T10:15:30Z" })).toBe(key);
    expect(stableHoldKey({ ...parts, occurredAt: "2026-03-01T11:15:30+01:00" })).toBe(key);
  });

  it("changes when the payment identity changes", () => {
    const key = stableHoldKey(parts);
    expect(stableHoldKey({ ...parts, amountMinor: 12_501 })).not.toBe(key);
    expect(stableHoldKey({ ...parts, subjectId: "TX-43" })).not.toBe(key);
    expect(stableHoldKey({ ...parts, nonce: "retry-1" })).not.toBe(key);
  });
});

// ---------------------------------------------------------------------------
// DB-gated integration (self-skips without a local database). Run for real:
//   bun --env-file=../../.env.local --conditions=react-server test tests/failsafe.test.ts
// ---------------------------------------------------------------------------

describe("rule kill switch (local dev database)", () => {
  it("kills and restores a rule through the service", async () => {
    let dbModule: typeof import("@repo/database") | null = null;
    let riskModule: typeof import("../src/risk/service") | null = null;
    try {
      dbModule = await import("@repo/database");
      riskModule = await import("../src/risk/service");
      const { sql } = await import("drizzle-orm");
      await dbModule.db.execute(sql`select 1`);
    } catch {
      return; // self-skip
    }
    if (!dbModule || !riskModule) return;
    const { eq } = await import("drizzle-orm");
    const db = dbModule.db;
    const runId = `kill-${Date.now()}`;
    const adminId = `${runId}-admin`;
    await db.insert(dbModule.users).values({
      id: adminId,
      name: "kill-admin",
      email: `${adminId}@trustpay.test`,
      emailVerified: true,
      role: "admin",
    });
    const [rule] = await db
      .insert(dbModule.riskRules)
      .values({
        code: `${runId}-rule`,
        name: "Kill switch test",
        scope: "*",
        condition: { type: "amount", threshold: 1 },
        action: "block",
        priority: 7,
        owner: "risk@trustpay.dz",
        status: "enforced",
        testRef: "test://risk/kill-switch",
        backtest: { precision: 0.9 },
        createdById: adminId,
      })
      .returning();
    try {
      const service = riskModule.createRiskService({ database: db });
      const admin = { userId: adminId, role: "admin" as const };
      const killed = await service.setRuleKillSwitch(admin, {
        ruleId: rule!.id,
        killed: true,
        reason: "drill",
      });
      expect(killed.enabled).toBe(false);
      expect(killed.killedAt).not.toBeNull();
      expect(killed.killReason).toBe("drill");
      const restored = await service.setRuleKillSwitch(admin, {
        ruleId: rule!.id,
        killed: false,
      });
      expect(restored.enabled).toBe(true);
      expect(restored.killedAt).toBeNull();
      expect(restored.killReason).toBeNull();
    } finally {
      await db.delete(dbModule.riskRules).where(eq(dbModule.riskRules.id, rule!.id));
      await db.delete(dbModule.users).where(eq(dbModule.users.id, adminId));
    }
  });
});
