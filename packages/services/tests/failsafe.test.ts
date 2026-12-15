import { describe, expect, it } from "bun:test";
import {
  CircuitBreaker,
  chooseDegradationMode,
  idempotencyKey,
  withLatencyBudget,
  type DegradationInput,
  type ScoringMode,
} from "../src/risk/failsafe/failsafe";
import {
  evaluateRuleLifecycle,
  type RuleStatus,
  type RuleVersion,
} from "../src/risk/failsafe/rules-lifecycle";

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
