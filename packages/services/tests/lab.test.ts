import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { and, eq, sql } from "drizzle-orm";
import {
  LAB_CURRENCY,
  LAB_PERSONAS,
  LAB_SCENARIOS,
  LAB_TARGET_BALANCES_MINOR,
  computeLabVerdict,
  isLabUserId,
  scenarioByCode,
} from "../src/lab/pure";

// Pure tests run everywhere: `bun test packages/services/tests/lab.test.ts`.
// DB-gated scenario tests run with
//   bun --env-file=.env.local --conditions=react-server test packages/services/tests/lab.test.ts
// (plus dummy UPSTASH_* env vars). They self-skip without a local DB.
// Scenarios only ever touch seeded lab personas (trustpay_lab_*); the
// suite snapshots a non-lab wallet (alice) to assert isolation, restores
// every rule it toggles, and resets the sandbox when done. Ledger history
// is never deleted — reset rebalances via balanced postings.

type DbModule = typeof import("@repo/database");
type LabModule = typeof import("../src/lab/index");
type LedgerModule = typeof import("../src/ledger/index");

let dbModule: DbModule | null = null;
let labModule: LabModule | null = null;
let ledgerModule: LedgerModule | null = null;

const ADMIN = { userId: "trustpay_admin", role: "admin" as const };

describe("lab pure model", () => {
  it("catalog covers all 10 frozen scenarios with rule mappings", () => {
    expect(LAB_SCENARIOS.map((s) => s.code)).toEqual([
      "baseline",
      "card_testing",
      "account_takeover",
      "phishing_payout",
      "structuring",
      "velocity_fraud",
      "refund_abuse",
      "chargeback_abuse",
      "merchant_collusion",
      "credential_stuffing",
    ]);
    expect(scenarioByCode("structuring")?.ruleCodes).toContain("structuring_hold");
    expect(scenarioByCode("credential_stuffing")?.ruleCodes).toContain("login_anomaly_lockout");
    expect(scenarioByCode("nope")).toBeNull();
  });

  it("lab user guard accepts only seeded lab personas", () => {
    expect(isLabUserId(LAB_PERSONAS.victim)).toBe(true);
    expect(isLabUserId("trustpay_alice")).toBe(false);
    expect(isLabUserId(null)).toBe(false);
    expect(LAB_TARGET_BALANCES_MINOR[LAB_PERSONAS.victim]).toBe(1_000_000);
    expect(LAB_CURRENCY).toBe("DZD");
  });

  it("verdict: stopped when a step is held, succeeded when all allowed", () => {
    const structuring = scenarioByCode("structuring")!;
    const held = computeLabVerdict(structuring, [
      {
        index: 1,
        kind: "transfer",
        decision: "allowed",
        amountMinor: 99_000,
        ruleCode: null,
        score: null,
      },
      {
        index: 5,
        kind: "transfer",
        decision: "held",
        amountMinor: 99_000,
        ruleCode: "structuring_hold",
        score: 80,
      },
    ]);
    expect(held.verdict).toBe("stopped");
    expect(held.stoppedBy).toBe("structuring_hold");

    const allowed = computeLabVerdict(structuring, [
      {
        index: 1,
        kind: "transfer",
        decision: "allowed",
        amountMinor: 99_000,
        ruleCode: null,
        score: null,
      },
    ]);
    expect(allowed.verdict).toBe("succeeded");

    const baseline = computeLabVerdict(scenarioByCode("baseline")!, [
      {
        index: 1,
        kind: "transfer",
        decision: "allowed",
        amountMinor: 2500,
        ruleCode: null,
        score: null,
      },
    ]);
    expect(baseline.verdict).toBe("baseline_passed");
  });
});

describe("lab scenarios (DB-gated, lab personas only)", () => {
  let aliceBalanceBefore = 0;

  beforeAll(async () => {
    try {
      dbModule = (await import("@repo/database")) as DbModule;
      labModule = (await import("../src/lab/index")) as LabModule;
      ledgerModule = (await import("../src/ledger/index")) as LedgerModule;
      await dbModule.db.execute(sql`select 1`);
      // Lab personas must exist (seed:trustpay). Skip gracefully otherwise.
      const [victim] = await dbModule.db
        .select({ id: dbModule.users.id })
        .from(dbModule.users)
        .where(eq(dbModule.users.id, LAB_PERSONAS.victim))
        .limit(1);
      if (!victim) {
        dbModule = null;
        labModule = null;
        ledgerModule = null;
        return;
      }
      const [aliceWallet] = await dbModule.db
        .select({ balanceMinor: dbModule.wallets.balanceMinor })
        .from(dbModule.wallets)
        .where(
          and(
            eq(dbModule.wallets.ownerUserId, "trustpay_alice"),
            eq(dbModule.wallets.currency, "DZD"),
            eq(dbModule.wallets.kind, "user"),
          ),
        )
        .limit(1);
      aliceBalanceBefore = aliceWallet?.balanceMinor ?? 0;
      // Start from a clean sandbox (balances + velocity windows).
      await labModule.createLabService({}).resetSandbox(ADMIN, {});
    } catch {
      dbModule = null;
      labModule = null;
      ledgerModule = null;
    }
  });

  afterAll(async () => {
    if (!dbModule || !labModule) return;
    try {
      const service = labModule.createLabService({});
      await service.resetSandbox(ADMIN, {});
      // Ensure every rule the suite toggled is back on.
      await dbModule.db
        .update(dbModule.riskRules)
        .set({ enabled: true })
        .where(eq(dbModule.riskRules.code, "structuring_hold"));
      await dbModule.db
        .update(dbModule.riskRules)
        .set({ enabled: true })
        .where(eq(dbModule.riskRules.code, "velocity_hold"));
    } catch {
      // Best-effort sandbox restore.
    }
  });

  function ready(): boolean {
    return dbModule !== null && labModule !== null;
  }

  it(
    "structuring is held with defenses on and drains with them off",
    { timeout: 180_000 },
    async () => {
      if (!ready()) return;
      const service = labModule!.createLabService({});

      const defended = await service.runScenario(ADMIN, {
        scenario: "structuring",
        defenseEnabled: true,
      });
      expect(defended.status).toBe("completed");
      expect(defended.outcome?.["verdict"]).toBe("stopped");
      expect(Number(defended.outcome?.["heldCount"])).toBeGreaterThanOrEqual(1);

      const events = await service.listRunEvents(ADMIN, { runId: defended.id });
      const heldStep = events.items.find((e) => e.meta["decision"] === "held");
      expect(heldStep).toBeDefined();

      const undefended = await service.runScenario(ADMIN, {
        scenario: "structuring",
        defenseEnabled: false,
      });
      expect(undefended.outcome?.["verdict"]).toBe("succeeded");
      expect(undefended.outcome?.["drainedMinor"]).toBe(8 * 99_000);
    },
  );

  it("velocity fraud is held with defenses on and succeeds off", { timeout: 180_000 }, async () => {
    if (!ready()) return;
    const service = labModule!.createLabService({});

    const defended = await service.runScenario(ADMIN, {
      scenario: "velocity_fraud",
      defenseEnabled: true,
    });
    expect(defended.outcome?.["verdict"]).toBe("stopped");

    const undefended = await service.runScenario(ADMIN, {
      scenario: "velocity_fraud",
      defenseEnabled: false,
    });
    expect(undefended.outcome?.["verdict"]).toBe("succeeded");
  });

  it("remaining scenarios stop with defenses on", { timeout: 300_000 }, async () => {
    if (!ready()) return;
    const service = labModule!.createLabService({});
    for (const code of [
      "card_testing",
      "account_takeover",
      "phishing_payout",
      "refund_abuse",
      "chargeback_abuse",
      "merchant_collusion",
      "credential_stuffing",
    ] as const) {
      const run = await service.runScenario(ADMIN, { scenario: code, defenseEnabled: true });
      expect(run.outcome?.["verdict"]).toBe("stopped");
    }
    const baseline = await service.runScenario(ADMIN, {
      scenario: "baseline",
      defenseEnabled: true,
    });
    expect(baseline.outcome?.["verdict"]).toBe("baseline_passed");
  });

  it("chargeback drains the seller with defenses off", { timeout: 180_000 }, async () => {
    if (!ready()) return;
    const service = labModule!.createLabService({});
    const undefended = await service.runScenario(ADMIN, {
      scenario: "chargeback_abuse",
      defenseEnabled: false,
    });
    expect(undefended.outcome?.["verdict"]).toBe("succeeded");
    expect(undefended.outcome?.["drainedMinor"]).toBe(10_000);
  });

  it(
    "QR adversarial library stops defended and succeeds undefended",
    { timeout: 180_000 },
    async () => {
      if (!ready()) return;
      const service = labModule!.createLabService({});
      const defended = await service.runQrAdversarial(ADMIN, { defenseEnabled: true });
      expect(defended.scenario).toBe("qr_adversarial");
      expect(defended.status).toBe("completed");
      expect(defended.outcome?.["verdict"]).toBe("stopped");
      expect(Number(defended.outcome?.["blockedCount"])).toBeGreaterThanOrEqual(1);
      const defendedEvents = await service.listRunEvents(ADMIN, { runId: defended.id });
      expect(defendedEvents.items.some((event) => event.kind === "step")).toBe(true);

      // Defense off disables the named control per scenario through the defense
      // profile: every QR attack shape is then allowed.
      const undefended = await service.runQrAdversarial(ADMIN, { defenseEnabled: false });
      expect(undefended.outcome?.["verdict"]).toBe("succeeded");
      expect(Number(undefended.outcome?.["blockedCount"])).toBe(0);
    },
  );

  it("non-admin actors and non-lab targets are rejected", async () => {
    if (!ready()) return;
    const service = labModule!.createLabService({});
    await expect(
      service.runScenario({ userId: LAB_PERSONAS.victim, role: "user" }, { scenario: "baseline" }),
    ).rejects.toMatchObject({ code: "LAB_FORBIDDEN" });
    await expect(
      service.runScenario(ADMIN, { scenario: "baseline", targetUserId: "trustpay_alice" }),
    ).rejects.toMatchObject({ code: "LAB_NOT_LAB_USER" });
  });

  it("defense toggles restore rule state after a run", async () => {
    if (!ready()) return;
    const service = labModule!.createLabService({});
    await service.runScenario(ADMIN, { scenario: "structuring", defenseEnabled: false });
    const [rule] = await dbModule!.db
      .select({ enabled: dbModule!.riskRules.enabled })
      .from(dbModule!.riskRules)
      .where(eq(dbModule!.riskRules.code, "structuring_hold"))
      .limit(1);
    expect(rule?.enabled).toBe(true);
  });

  it("isolation: non-lab wallets untouched across the suite", async () => {
    if (!ready()) return;
    const [aliceWallet] = await dbModule!.db
      .select({ balanceMinor: dbModule!.wallets.balanceMinor })
      .from(dbModule!.wallets)
      .where(
        and(
          eq(dbModule!.wallets.ownerUserId, "trustpay_alice"),
          eq(dbModule!.wallets.currency, "DZD"),
          eq(dbModule!.wallets.kind, "user"),
        ),
      )
      .limit(1);
    expect(aliceWallet?.balanceMinor).toBe(aliceBalanceBefore);
  });

  it(
    "tier showcase builds live + simulated tiers and delivers Tier 3/4 notifications",
    { timeout: 240_000 },
    async () => {
      if (!ready()) return;
      const published: Array<{ kind: string; recipient: string }> = [];
      const service = labModule!.createLabService({
        notifier: {
          async publish(draft) {
            published.push({ kind: draft.kind, recipient: draft.recipientUserId });
            return { id: `fake-notification-${published.length}` };
          },
        },
      });

      const record = await service.runTierShowcase(ADMIN);
      expect(record.status).toBe("completed");
      const report = record.result;
      expect(report.mode).toBe("simulated");
      expect(report.tier0.mode).toBe("live");
      expect(report.tier0.verdict).toBe("stopped");
      expect(report.tier0.blockedCount).toBeGreaterThan(0);
      expect(report.tier1.mode).toBe("live");
      expect(report.tier1.verdict).toBe("stopped");
      expect(report.tier1.stoppedBy).toBeTruthy();
      expect(report.tier2.mode).toBe("simulated");
      expect(report.tier2.recommendedDisposition).toBe("confirmed_fraud");
      expect(report.tier2.proposedActions[0]?.actionType).toBe("escalate_case");
      expect(report.tier3.counts).toMatchObject({
        cases: 2,
        confirmedFraud: 1,
        legitimate: 1,
      });
      expect(report.tier3.notifications).toHaveLength(1);
      expect(report.tier3.notifications[0]).toMatchObject({
        kind: "lab.tier3_report",
        audience: "staff",
        delivered: true,
      });
      expect(report.tier4.decisions).toHaveLength(2);
      expect(report.tier4.notifications).toHaveLength(2);
      expect(report.tier4.notifications.map((item) => item.kind)).toEqual([
        "lab.tier4_report",
        "lab.tier4_decision",
      ]);
      expect(report.tier4.notifications[1]).toMatchObject({
        audience: "customer",
        recipientUserId: LAB_PERSONAS.victim,
        delivered: true,
      });
      expect(published.map((item) => item.kind)).toEqual([
        "lab.tier3_report",
        "lab.tier4_report",
        "lab.tier4_decision",
      ]);

      const latest = await service.getLatestTierShowcase(ADMIN);
      expect(latest?.id).toBe(record.id);
      expect(latest?.result.tier3.notifications[0]?.notificationId).toBe("fake-notification-1");
      await expect(
        service.getLatestTierShowcase({ userId: LAB_PERSONAS.victim, role: "user" }),
      ).rejects.toMatchObject({ code: "LAB_FORBIDDEN" });
    },
  );

  it(
    "reset restores lab balances and the ledger still reconciles",
    { timeout: 180_000 },
    async () => {
      if (!ready()) return;
      const service = labModule!.createLabService({});
      await service.runScenario(ADMIN, { scenario: "velocity_fraud", defenseEnabled: false });
      const reset = await service.resetSandbox(ADMIN, {});
      expect(reset.reset).toBe(true);
      const [victimWallet] = await dbModule!.db
        .select({ balanceMinor: dbModule!.wallets.balanceMinor })
        .from(dbModule!.wallets)
        .where(
          and(
            eq(dbModule!.wallets.ownerUserId, LAB_PERSONAS.victim),
            eq(dbModule!.wallets.currency, "DZD"),
            eq(dbModule!.wallets.kind, "user"),
          ),
        )
        .limit(1);
      expect(victimWallet?.balanceMinor).toBe(LAB_TARGET_BALANCES_MINOR[LAB_PERSONAS.victim]);

      // The explicit reset is a clean slate: runs, their events, showcase
      // reports and per-scenario defense overrides are gone, and the
      // lab-managed rules are enabled again.
      const [runsLeft] = await dbModule!.db
        .select({ n: sql<number>`count(*)::int` })
        .from(dbModule!.labRuns);
      expect(Number(runsLeft?.n ?? 0)).toBe(0);
      const [eventsLeft] = await dbModule!.db
        .select({ n: sql<number>`count(*)::int` })
        .from(dbModule!.labRunEvents);
      expect(Number(eventsLeft?.n ?? 0)).toBe(0);
      const [showcasesLeft] = await dbModule!.db
        .select({ n: sql<number>`count(*)::int` })
        .from(dbModule!.labTierShowcases);
      expect(Number(showcasesLeft?.n ?? 0)).toBe(0);
      const [settingsLeft] = await dbModule!.db
        .select({ n: sql<number>`count(*)::int` })
        .from(dbModule!.labDefenseSettings);
      expect(Number(settingsLeft?.n ?? 0)).toBe(0);
      const [velocityRule] = await dbModule!.db
        .select({ enabled: dbModule!.riskRules.enabled })
        .from(dbModule!.riskRules)
        .where(eq(dbModule!.riskRules.code, "velocity_hold"))
        .limit(1);
      expect(velocityRule?.enabled).toBe(true);

      // Lab-scoped reconcile: every lab wallet's balance must equal the sum
      // of its ledger entries. (A global DZD reconcile can transiently flag
      // the shared clearing wallet while other Wave-2 suites clean up their
      // throwaway wallets on this shared DB; that is not lab-caused.)
      void ledgerModule;
      const labWallets = await dbModule!.db
        .select()
        .from(dbModule!.wallets)
        .where(
          and(
            eq(dbModule!.wallets.currency, "DZD"),
            sql`${dbModule!.wallets.ownerUserId} like 'trustpay_lab_%'`,
          ),
        );
      expect(labWallets.length).toBeGreaterThanOrEqual(5);
      for (const wallet of labWallets) {
        const rows = await dbModule!.db
          .select({ sum: sql<number>`coalesce(sum(${dbModule!.ledgerEntries.amountMinor}),0)` })
          .from(dbModule!.ledgerEntries)
          .where(eq(dbModule!.ledgerEntries.walletId, wallet.id));
        expect(Number(rows[0]?.sum ?? 0)).toBe(wallet.balanceMinor);
      }
    },
  );
});
