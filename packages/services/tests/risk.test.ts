import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import {
  evaluateRules,
  type RiskRequestLike,
  type RiskRuleLike,
  type RiskSignals,
} from "../src/risk/pure";

// Pure rule tests run everywhere: `bun test packages/services/tests/risk.test.ts`.
// Boundary semantics under test:
// - velocity: (prior in window + current) >= maxCount fires
// - amount_threshold / new_recipient: amountMinor >= thresholdMinor fires
// - structuring: >= minCount payments in [lowerBand, threshold) fires
// - login_anomaly: failedLoginCount >= maxFailedLogins fires
// - refund_velocity: (prior refunds in window + current) >= maxCount fires

const now = new Date("2026-01-01T12:00:00.000Z");
const minutesAgo = (n: number) => new Date(now.getTime() - n * 60_000);

function signals(overrides: Partial<RiskSignals> = {}): RiskSignals {
  return {
    recentPayments: [],
    priorPaymentCountToCounterparty: 3,
    isKnownContact: true,
    recentRefunds: [],
    failedLoginCount: 0,
    deviceIsNew: false,
    actorBanned: false,
    counterpartyBanned: false,
    ...overrides,
  };
}

function request(overrides: Partial<RiskRequestLike> = {}): RiskRequestLike {
  return {
    action: "transfer",
    actorUserId: "user-a",
    counterpartyUserId: "user-b",
    currency: "USD",
    amountMinor: 10_000,
    ...overrides,
  };
}

function rule(
  overrides: Partial<RiskRuleLike> & Pick<RiskRuleLike, "code" | "condition">,
): RiskRuleLike {
  return {
    id: `rule-${overrides.code}`,
    scope: "payment",
    action: "hold",
    scoreContribution: 50,
    enabled: true,
    priority: 10,
    ...overrides,
  };
}

describe("risk pure evaluation", () => {
  it("velocity fires at the boundary (10th in 10min) and not below", () => {
    const velocity = rule({
      code: "velocity_hold",
      condition: { type: "velocity", windowMinutes: 10, maxCount: 10 },
    });
    const ninePrior = Array.from({ length: 9 }, () => ({
      amountMinor: 100,
      createdAt: minutesAgo(1),
    }));
    const fired = evaluateRules({
      rules: [velocity],
      request: request(),
      signals: signals({ recentPayments: ninePrior }),
      now,
    });
    expect(fired.decision).toBe("hold");
    expect(fired.reason).toBe("velocity_hold");

    const eightPrior = ninePrior.slice(0, 8);
    const notFired = evaluateRules({
      rules: [velocity],
      request: request(),
      signals: signals({ recentPayments: eightPrior }),
      now,
    });
    expect(notFired.decision).toBe("allow");

    // Prior payments older than the window do not count.
    const stale = evaluateRules({
      rules: [velocity],
      request: request(),
      signals: signals({
        recentPayments: Array.from({ length: 20 }, () => ({
          amountMinor: 100,
          createdAt: minutesAgo(11),
        })),
      }),
      now,
    });
    expect(stale.decision).toBe("allow");
  });

  it("amount_threshold fires at >= $2,000.00 and not below", () => {
    const amountRule = rule({
      code: "amount_threshold_challenge",
      action: "challenge",
      condition: { type: "amount_threshold", thresholdMinor: 200_000 },
    });
    expect(
      evaluateRules({
        rules: [amountRule],
        request: request({ amountMinor: 200_000 }),
        signals: signals(),
        now,
      }).decision,
    ).toBe("challenge");
    expect(
      evaluateRules({
        rules: [amountRule],
        request: request({ amountMinor: 199_999 }),
        signals: signals(),
        now,
      }).decision,
    ).toBe("allow");
  });

  it("new_recipient fires at >= $500.00 only for first payments to non-contacts", () => {
    const newRecipient = rule({
      code: "new_recipient_hold",
      condition: { type: "new_recipient", thresholdMinor: 50_000 },
    });
    const fresh = signals({ priorPaymentCountToCounterparty: 0, isKnownContact: false });
    expect(
      evaluateRules({
        rules: [newRecipient],
        request: request({ amountMinor: 50_000 }),
        signals: fresh,
        now,
      }).decision,
    ).toBe("hold");
    expect(
      evaluateRules({
        rules: [newRecipient],
        request: request({ amountMinor: 49_999 }),
        signals: fresh,
        now,
      }).decision,
    ).toBe("allow");
    // Known contact or prior payment -> no hit even at/above threshold.
    expect(
      evaluateRules({
        rules: [newRecipient],
        request: request({ amountMinor: 50_000 }),
        signals: signals({ priorPaymentCountToCounterparty: 0, isKnownContact: true }),
        now,
      }).decision,
    ).toBe("allow");
    expect(
      evaluateRules({
        rules: [newRecipient],
        request: request({ amountMinor: 50_000 }),
        signals: signals({ priorPaymentCountToCounterparty: 1, isKnownContact: false }),
        now,
      }).decision,
    ).toBe("allow");
  });

  it("structuring fires on 5 x $990 (just under $1,000) and not on 4", () => {
    const structuring = rule({
      code: "structuring_hold",
      condition: {
        type: "structuring",
        thresholdMinor: 100_000,
        lowerBandMinor: 90_000,
        windowMinutes: 60,
        minCount: 5,
      },
    });
    const fourPrior990 = Array.from({ length: 4 }, () => ({
      amountMinor: 99_000,
      createdAt: minutesAgo(5),
    }));
    expect(
      evaluateRules({
        rules: [structuring],
        request: request({ amountMinor: 99_000 }),
        signals: signals({ recentPayments: fourPrior990 }),
        now,
      }).decision,
    ).toBe("hold");
    expect(
      evaluateRules({
        rules: [structuring],
        request: request({ amountMinor: 99_000 }),
        signals: signals({ recentPayments: fourPrior990.slice(0, 3) }),
        now,
      }).decision,
    ).toBe("allow");
    // Amounts outside the just-under band do not count.
    expect(
      evaluateRules({
        rules: [structuring],
        request: request({ amountMinor: 50_000 }),
        signals: signals({ recentPayments: fourPrior990 }),
        now,
      }).decision,
    ).toBe("allow");
  });

  it("blacklist fires for blacklisted counterparty, banned actor, and not otherwise", () => {
    const blacklist = rule({
      code: "blacklist_global",
      scope: "*",
      action: "block",
      scoreContribution: 100,
      condition: { type: "blacklist", entries: [{ kind: "user", value: "user-b" }] },
    });
    expect(
      evaluateRules({ rules: [blacklist], request: request(), signals: signals(), now }).decision,
    ).toBe("block");
    expect(
      evaluateRules({
        rules: [blacklist],
        request: request({ counterpartyUserId: "user-c" }),
        signals: signals(),
        now,
      }).decision,
    ).toBe("allow");
    expect(
      evaluateRules({
        rules: [blacklist],
        request: request({ counterpartyUserId: "user-c" }),
        signals: signals({ actorBanned: true }),
        now,
      }).decision,
    ).toBe("block");
  });

  it("device_mismatch and login_anomaly fire at their signals", () => {
    const device = rule({
      code: "device_mismatch_challenge",
      scope: "*",
      action: "challenge",
      condition: { type: "device_mismatch" },
    });
    expect(
      evaluateRules({
        rules: [device],
        request: request(),
        signals: signals({ deviceIsNew: true }),
        now,
      }).decision,
    ).toBe("challenge");
    expect(
      evaluateRules({ rules: [device], request: request(), signals: signals(), now }).decision,
    ).toBe("allow");

    const login = rule({
      code: "login_anomaly_lockout",
      scope: "login",
      action: "block",
      condition: { type: "login_anomaly", windowMinutes: 60, maxFailedLogins: 10 },
    });
    const loginRequest = request({
      action: "login",
      amountMinor: 0,
      counterpartyUserId: undefined,
    });
    expect(
      evaluateRules({
        rules: [login],
        request: loginRequest,
        signals: signals({ failedLoginCount: 10 }),
        now,
      }).decision,
    ).toBe("block");
    expect(
      evaluateRules({
        rules: [login],
        request: loginRequest,
        signals: signals({ failedLoginCount: 9 }),
        now,
      }).decision,
    ).toBe("allow");
  });

  it("refund_velocity fires at the 5th refund in the window", () => {
    const refundRule = rule({
      code: "refund_velocity_hold",
      scope: "refund",
      condition: { type: "refund_velocity", windowMinutes: 60, maxCount: 5 },
    });
    const refundRequest = request({ action: "refund" });
    const fourPrior = Array.from({ length: 4 }, () => ({
      amountMinor: 100,
      createdAt: minutesAgo(2),
    }));
    expect(
      evaluateRules({
        rules: [refundRule],
        request: refundRequest,
        signals: signals({ recentRefunds: fourPrior }),
        now,
      }).decision,
    ).toBe("hold");
    expect(
      evaluateRules({
        rules: [refundRule],
        request: refundRequest,
        signals: signals({ recentRefunds: fourPrior.slice(0, 3) }),
        now,
      }).decision,
    ).toBe("allow");
  });

  it("precedence is block > hold > challenge > allow regardless of priority order", () => {
    const rules = [
      rule({
        code: "amount_threshold_challenge",
        action: "challenge",
        priority: 1,
        condition: { type: "amount_threshold", thresholdMinor: 100_000 },
      }),
      rule({
        code: "structuring_hold",
        action: "hold",
        priority: 99,
        condition: {
          type: "structuring",
          thresholdMinor: 100_000,
          lowerBandMinor: 90_000,
          windowMinutes: 60,
          minCount: 1,
        },
      }),
      rule({
        code: "blacklist_global",
        scope: "*",
        action: "block",
        scoreContribution: 100,
        priority: 50,
        condition: { type: "blacklist", entries: [{ kind: "user", value: "user-b" }] },
      }),
    ];
    // amount_threshold fires at >= 100_000; structuring needs in-band priors
    // whose aggregate reaches the 100_000 threshold (2 x $990 priors).
    const contested = signals({
      recentPayments: Array.from({ length: 2 }, () => ({
        amountMinor: 99_000,
        createdAt: minutesAgo(5),
      })),
    });
    const result = evaluateRules({
      rules,
      request: request({ amountMinor: 100_000 }),
      signals: contested,
      now,
    });
    expect(result.decision).toBe("block");
    expect(result.reason).toBe("blacklist_global");
    expect(result.score).toBe(50 + 50 + 100);

    const withoutBlacklist = evaluateRules({
      rules: rules.slice(0, 2),
      request: request({ amountMinor: 100_000 }),
      signals: contested,
      now,
    });
    expect(withoutBlacklist.decision).toBe("hold");
  });

  it("disabled rules never hit (toggle takes effect immediately)", () => {
    const structuring = rule({
      code: "structuring_hold",
      enabled: false,
      condition: {
        type: "structuring",
        thresholdMinor: 100_000,
        lowerBandMinor: 90_000,
        windowMinutes: 60,
        minCount: 1,
      },
    });
    const result = evaluateRules({
      rules: [structuring],
      request: request({ amountMinor: 99_000 }),
      signals: signals(),
      now,
    });
    expect(result.decision).toBe("allow");
    expect(result.ruleHits).toHaveLength(0);
  });

  it("out-of-scope rules do not hit", () => {
    const loginRule = rule({
      code: "login_anomaly_lockout",
      scope: "login",
      action: "block",
      condition: { type: "login_anomaly", maxFailedLogins: 1 },
    });
    const result = evaluateRules({
      rules: [loginRule],
      request: request({ action: "transfer" }),
      signals: signals({ failedLoginCount: 99 }),
      now,
    });
    expect(result.decision).toBe("allow");
  });
});

// ---------------------------------------------------------------------------
// DB-gated integration (self-skips without a local database, same pattern as
// ledger.test.ts). Run for real with:
//   bun --env-file=.env.local --conditions=react-server test \
//     packages/services/tests/risk.test.ts
// ---------------------------------------------------------------------------

type DbModule = typeof import("@repo/database");
type RiskModule = typeof import("../src/risk/service");

let dbModule: DbModule | null = null;
let riskModule: RiskModule | null = null;
const runId = `risk-test-${Date.now()}`;
const createdUserIds: string[] = [];
const createdWalletIds: string[] = [];
const createdRuleIds: string[] = [];

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    riskModule = (await import("../src/risk/service")) as RiskModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);
  } catch {
    dbModule = null;
    riskModule = null;
  }
});

afterAll(async () => {
  if (!dbModule) return;
  const { sql } = await import("drizzle-orm");
  const db = dbModule.db;
  // Cleanup order respects FKs: events -> audit rows -> rules -> holds/txs -> wallets -> users.
  const events = await db
    .select({ id: dbModule.riskEvents.id })
    .from(dbModule.riskEvents)
    .where(
      createdUserIds.length > 0
        ? sql`(${dbModule.riskEvents.meta} ->> 'testRunId' = ${runId} or ${dbModule.riskEvents.userId} in (${sql.join(
            createdUserIds.map((id) => sql`${id}`),
            sql`, `,
          )}))`
        : sql`${dbModule.riskEvents.meta} ->> 'testRunId' = ${runId}`,
    );
  const eventIds = events.map((e) => e.id);
  if (eventIds.length > 0) {
    await db.delete(dbModule.auditLogs).where(
      sql`${dbModule.auditLogs.entityId} in (${sql.join(
        eventIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
    await db.delete(dbModule.riskEvents).where(
      sql`${dbModule.riskEvents.id} in (${sql.join(
        eventIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
  }
  if (createdRuleIds.length > 0) {
    await db.delete(dbModule.riskRules).where(
      sql`${dbModule.riskRules.id} in (${sql.join(
        createdRuleIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
  }
  await db
    .delete(dbModule.walletHolds)
    .where(
      sql`${dbModule.walletHolds.walletId} in (${sql.join(
        createdWalletIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    )
    .catch(() => undefined);
  await db
    .delete(dbModule.ledgerTransactions)
    .where(sql`${dbModule.ledgerTransactions.idempotencyKey} like ${`${runId}%`}`);
  if (createdWalletIds.length > 0) {
    await db.delete(dbModule.wallets).where(
      sql`${dbModule.wallets.id} in (${sql.join(
        createdWalletIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
  }
  if (createdUserIds.length > 0) {
    // Transfers reference users with RESTRICT FKs; remove test transfers first.
    await db.delete(dbModule.transfers).where(
      sql`${dbModule.transfers.senderUserId} in (${sql.join(
        createdUserIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
    await db.delete(dbModule.transfers).where(
      sql`${dbModule.transfers.recipientUserId} in (${sql.join(
        createdUserIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
    await db.delete(dbModule.users).where(
      sql`${dbModule.users.id} in (${sql.join(
        createdUserIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
  }
});

async function makeUser(label: string, role = "user"): Promise<string> {
  const id = `${runId}-${label}`;
  createdUserIds.push(id);
  await dbModule!.db.insert(dbModule!.users).values({
    id,
    name: label,
    email: `${id}@trustpay.test`,
    emailVerified: true,
    role,
  });
  return id;
}

async function makeWallet(label: string, balanceMinor = 0): Promise<string> {
  const [row] = await dbModule!.db
    .insert(dbModule!.wallets)
    .values({
      ownerUserId: null,
      kind: "system",
      label,
      currency: "USD",
      balanceMinor,
      heldMinor: 0,
      status: "active",
    })
    .returning({ id: dbModule!.wallets.id });
  createdWalletIds.push(row!.id);
  return row!.id;
}

describe("risk DB integration (local dev database)", () => {
  it("structuring holds, toggling the rule off lets it pass, review releases the hold and audits", async () => {
    if (!dbModule || !riskModule) return; // self-skip
    const { eq } = await import("drizzle-orm");
    const risk = riskModule.createRiskService();
    const adminId = await makeUser("admin", "admin");
    const actorId = await makeUser("actor");
    const counterpartyId = await makeUser("counterparty");
    const admin = { userId: adminId, role: "admin" };

    // Dedicated structuring rule (minCount 2 incl. current, $900-$999 band).
    const created = await risk.createRule(admin, {
      code: `${runId}-structuring`,
      name: "test structuring",
      scope: "payment",
      action: "hold",
      scoreContribution: 80,
      priority: 10,
      condition: {
        type: "structuring",
        thresholdMinor: 100_000,
        lowerBandMinor: 90_000,
        windowMinutes: 60,
        minCount: 2,
      },
    });
    createdRuleIds.push(created.id);

    // One prior $990 transfer (inserted directly; A04 owns transfer creation).
    await dbModule.db.insert(dbModule.transfers).values({
      senderUserId: actorId,
      recipientUserId: counterpartyId,
      currency: "USD",
      amountMinor: 99_000,
      netMinor: 99_000,
      status: "completed",
      idempotencyKey: `${runId}-prior`,
    });

    const walletId = await makeWallet(`${runId} sender`, 1_000_000);
    const evaluation = await risk.evaluateWithEvent({
      action: "transfer",
      actorUserId: actorId,
      counterpartyUserId: counterpartyId,
      currency: "USD",
      amountMinor: 99_000,
      subjectId: `${runId}-subject`,
      meta: { testRunId: runId },
    });
    // Note: other seeded rules may also hit; structuring must be among hits.
    expect(evaluation.ruleHits.some((hit) => hit.ruleCode === `${runId}-structuring`)).toBe(true);
    expect(evaluation.eventId).not.toBeNull();

    // Enforcement: hold funds, then admin approves -> hold released, audit row written.
    const held = await risk.applyDecision({ userId: actorId, role: "user" }, evaluation, {
      request: {
        action: "transfer",
        actorUserId: actorId,
        counterpartyUserId: counterpartyId,
        currency: "USD",
        amountMinor: 99_000,
      },
      walletId,
      amountMinor: 99_000,
      currency: "USD",
      holdIdempotencyKey: `${runId}-hold`,
    });
    expect(held.decision).toBe("hold");

    const reviewed = await risk.reviewRiskEvent(admin, {
      eventId: evaluation.eventId!,
      decision: "allow",
      note: "verified by admin",
    });
    expect(reviewed.decision).toBe("allow");
    expect(reviewed.meta["holdAction"]).toBe("released");

    const auditRows = await dbModule.db
      .select({ id: dbModule.auditLogs.id })
      .from(dbModule.auditLogs)
      .where(eq(dbModule.auditLogs.entityId, evaluation.eventId!));
    expect(auditRows.length).toBeGreaterThan(0);

    // Toggle off -> same pattern no longer hits this rule immediately.
    await risk.updateRule(admin, { ruleId: created.id, enabled: false });
    const afterToggle = await risk.evaluateWithEvent({
      action: "transfer",
      actorUserId: actorId,
      counterpartyUserId: counterpartyId,
      currency: "USD",
      amountMinor: 99_000,
      meta: { testRunId: runId },
    });
    expect(afterToggle.ruleHits.some((hit) => hit.ruleCode === `${runId}-structuring`)).toBe(false);
  });

  it("challenge resume posts exactly once with a stub ledger", async () => {
    if (!dbModule || !riskModule) return; // self-skip
    const actorId = await makeUser("otp-actor");
    const counterpartyId = await makeUser("otp-counterparty");
    const walletA = await makeWallet(`${runId} otp-a`);
    const walletB = await makeWallet(`${runId} otp-b`);

    let postCount = 0;
    const stubLedger = {
      postTransaction: async (input: { idempotencyKey: string }) => {
        postCount += 1;
        return {
          id: `${runId}-posted-${postCount}`,
          kind: "transfer",
          currency: "USD",
          idempotencyKey: input.idempotencyKey,
          replayed: false,
          createdAt: new Date(),
          entries: [],
        };
      },
      releaseHold: async () => {
        throw new Error("not used");
      },
      createHold: async () => {
        throw new Error("not used");
      },
      getBalance: async () => {
        throw new Error("not used");
      },
      reconcile: async () => {
        throw new Error("not used");
      },
      captureHold: async () => {
        throw new Error("not used");
      },
      getBalanceByOwnerCurrency: async () => null,
      record: async () => ({ id: `${runId}-audit` }),
    };
    const risk = riskModule.createRiskService({
      // The stub ledger doubles as the AuditPort (record()) via deps.ledger.
      ledger: stubLedger as never,
      otpCodeGenerator: () => "424242",
    });

    const challenge = await risk.createChallengeIntent(
      { userId: actorId, role: "user" },
      {
        request: {
          action: "transfer",
          actorUserId: actorId,
          counterpartyUserId: counterpartyId,
          currency: "USD",
          amountMinor: 99_000,
          meta: { testRunId: runId },
        },
        payload: {
          type: "ledger_post",
          kind: "transfer",
          currency: "USD",
          idempotencyKey: `${runId}-resume-post`,
          entries: [
            { walletId: walletA, amountMinor: -99_000, currency: "USD" },
            { walletId: walletB, amountMinor: 99_000, currency: "USD" },
          ],
        },
        idempotencyKey: `${runId}-challenge`,
      },
    );
    expect(challenge.otpCode).toBe("424242");

    const first = await risk.verifyChallenge(
      { userId: actorId, role: "user" },
      { challengeId: challenge.challengeId, code: "424242" },
    );
    expect(first.verified).toBe(true);
    expect(first.resumed).toBe(true);
    expect(postCount).toBe(1);

    // Second verify (double-tap / retry) must not re-post.
    const second = await risk.verifyChallenge(
      { userId: actorId, role: "user" },
      { challengeId: challenge.challengeId, code: "424242" },
    );
    expect(second.alreadyConsumed).toBe(true);
    expect(postCount).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Fail-safe wiring in the real risk path (no database needed: an open breaker
// plus an unavailable database exercises the degraded branch end to end).
// ---------------------------------------------------------------------------

describe("risk evaluate fail-safe", () => {
  it("fails closed (hold, then block above the ceiling) and never allows when rules are unavailable", async () => {
    const { CircuitBreaker } = await import("../src/risk/failsafe/failsafe");
    const { createRiskService } = await import("../src/risk/service");
    const breaker = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 60_000 });
    breaker.recordFailure();
    const unavailableDatabase = {
      insert() {
        throw new Error("database unavailable");
      },
    };
    const risk = createRiskService({
      breaker,
      database: unavailableDatabase as never,
      failsafe: { latencyBudgetMs: 50 },
    });

    const low = await risk.evaluate({
      action: "transfer",
      actorUserId: "user-a",
      currency: "USD",
      amountMinor: 100_000,
    });
    expect(low.mode).toBe("fail_closed");
    expect(low.decision).toBe("hold");

    const high = await risk.evaluate({
      action: "transfer",
      actorUserId: "user-a",
      currency: "USD",
      amountMinor: 25_000_000,
    });
    expect(high.mode).toBe("fail_closed");
    expect(high.decision).toBe("block");
    expect(high.decision).not.toBe("allow");
  });

  it("rejects an invalid amount before touching the fail-safe path", async () => {
    const { createRiskService } = await import("../src/risk/service");
    const risk = createRiskService({ database: {} as never });
    await expect(
      risk.evaluate({ action: "transfer", currency: "USD", amountMinor: -1 }),
    ).rejects.toThrow();
  });
});
