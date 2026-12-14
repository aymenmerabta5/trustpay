import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import {
  advanceCadence,
  computeMerchantFeeMinor,
  computeProRataFeeReversal,
} from "../src/lifecycle/pure";

// Pure policy runs everywhere: `bun test packages/services/tests/lifecycle.test.ts`.
// The DB-gated suite loads `@repo/database` + services lazily and self-skips
// when no local database is configured. Run it for real with:
//   bun --env-file=.env.local --conditions=react-server test packages/services/tests/lifecycle.test.ts
//
// Hygiene: every entity is a throwaway created for this run (unique user ids,
// wallet labels and idempotency keys); cleanup deletes only those rows in FK
// order and never touches seeded wallets or ledger history.

describe("lifecycle pure policy", () => {
  it("computes pro-rata fee reversal (full refund reverses the whole fee)", () => {
    expect(
      computeProRataFeeReversal({
        originalAmountMinor: 10_000,
        originalFeeMinor: 320,
        refundAmountMinor: 10_000,
      }),
    ).toBe(320);
    expect(
      computeProRataFeeReversal({
        originalAmountMinor: 10_000,
        originalFeeMinor: 320,
        refundAmountMinor: 4000,
      }),
    ).toBe(128);
    expect(
      computeProRataFeeReversal({
        originalAmountMinor: 10_000,
        originalFeeMinor: 0,
        refundAmountMinor: 5000,
      }),
    ).toBe(0);
    // Refunds above the captured amount are clamped to the captured fee.
    expect(
      computeProRataFeeReversal({
        originalAmountMinor: 1000,
        originalFeeMinor: 30,
        refundAmountMinor: 99_000,
      }),
    ).toBe(30);
  });

  it("snapshots the merchant fee and never consumes the whole debit", () => {
    expect(computeMerchantFeeMinor({ amountMinor: 1200, feeBps: 290, feeFixedMinor: 30 })).toBe(64);
    expect(computeMerchantFeeMinor({ amountMinor: 10_000, feeBps: 290, feeFixedMinor: 30 })).toBe(
      320,
    );
    expect(computeMerchantFeeMinor({ amountMinor: 1, feeBps: 290, feeFixedMinor: 30 })).toBe(0);
    expect(computeMerchantFeeMinor({ amountMinor: 100, feeBps: 9000, feeFixedMinor: 30 })).toBe(99);
  });

  it("advances cadences with month-end clamping", () => {
    expect(advanceCadence(new Date("2026-01-31T00:00:00Z"), "month").toISOString()).toBe(
      "2026-02-28T00:00:00.000Z",
    );
    expect(advanceCadence(new Date("2024-02-29T00:00:00Z"), "year").toISOString()).toBe(
      "2025-02-28T00:00:00.000Z",
    );
    expect(advanceCadence(new Date("2026-01-01T00:00:00Z"), "day").toISOString()).toBe(
      "2026-01-02T00:00:00.000Z",
    );
    expect(advanceCadence(new Date("2026-01-01T00:00:00Z"), "week").toISOString()).toBe(
      "2026-01-08T00:00:00.000Z",
    );
  });
});

type DbModule = typeof import("@repo/database");
type LedgerModule = typeof import("../src/ledger/service");
type LifecycleModule = typeof import("../src/lifecycle/service");
type AdaptersModule = typeof import("../src/lifecycle/adapters");

let dbModule: DbModule | null = null;
let ledgerModule: LedgerModule | null = null;
let lifecycleModule: LifecycleModule | null = null;
let adaptersModule: AdaptersModule | null = null;

const RUN = `lc${Date.now()}`;
const BUYER = `test_lifecycle_buyer_${RUN}`;
const SELLER = `test_lifecycle_seller_${RUN}`;
const MERCHANT_OWNER = `test_lifecycle_merchant_${RUN}`;
const TEST_USERS = [BUYER, SELLER, MERCHANT_OWNER];
const createdWalletIds: string[] = [];
const notifications: Array<{ userId: string; kind: string }> = [];
let merchantId = "";

interface Harness {
  service: ReturnType<LifecycleModule["createLifecycleService"]>;
  ledger: ReturnType<LedgerModule["createLedgerService"]>;
  buyerUsd: string;
  sellerUsd: string;
  merchantOwnerUsd: string;
  clearingUsd: string;
  feeUsd: string;
}

let harness: Harness | null = null;

async function balanceOf(walletId: string): Promise<number> {
  return (await harness!.ledger.getBalance(walletId)).balanceMinor;
}

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    ledgerModule = (await import("../src/ledger/service")) as LedgerModule;
    lifecycleModule = (await import("../src/lifecycle/service")) as LifecycleModule;
    adaptersModule = (await import("../src/lifecycle/adapters")) as AdaptersModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);

    const { db, merchants, userProfiles, users, wallets } = dbModule;
    const { and, eq, sql: drizzleSql } = await import("drizzle-orm");
    const ledger = ledgerModule.createLedgerService();

    for (const [id, username] of [
      [BUYER, `lcbuyer${RUN}`],
      [SELLER, `lcseller${RUN}`],
      [MERCHANT_OWNER, `lcmerchant${RUN}`],
    ] as const) {
      await db
        .insert(users)
        .values({ id, name: username, email: `${id}@trustpay.test`, emailVerified: true })
        .onConflictDoNothing();
      await db
        .insert(userProfiles)
        .values({ userId: id, username, displayName: username })
        .onConflictDoNothing();
    }

    const makeWallet = async (values: {
      ownerUserId: string | null;
      kind: string;
      systemKind?: string;
      label: string;
    }): Promise<string> => {
      const [existing] = await db
        .select({ id: wallets.id })
        .from(wallets)
        .where(
          and(
            values.ownerUserId
              ? eq(wallets.ownerUserId, values.ownerUserId)
              : drizzleSql`${wallets.ownerUserId} is null`,
            eq(wallets.currency, "USD"),
            eq(wallets.label, values.label),
          ),
        )
        .limit(1);
      if (existing) return existing.id;
      const [row] = await db
        .insert(wallets)
        .values({ ...values, currency: "USD", balanceMinor: 0, heldMinor: 0, status: "active" })
        .returning({ id: wallets.id });
      createdWalletIds.push(row!.id);
      return row!.id;
    };

    const buyerUsd = await makeWallet({
      ownerUserId: BUYER,
      kind: "user",
      label: `test lifecycle buyer USD ${RUN}`,
    });
    const sellerUsd = await makeWallet({
      ownerUserId: SELLER,
      kind: "user",
      label: `test lifecycle seller USD ${RUN}`,
    });
    const merchantOwnerUsd = await makeWallet({
      ownerUserId: MERCHANT_OWNER,
      kind: "user",
      label: `test lifecycle merchant USD ${RUN}`,
    });
    const clearingUsd = await makeWallet({
      ownerUserId: null,
      kind: "system",
      systemKind: "clearing",
      label: `test lifecycle clearing USD ${RUN}`,
    });
    const feeUsd = await makeWallet({
      ownerUserId: null,
      kind: "system",
      systemKind: "fee_revenue",
      label: `test lifecycle fee USD ${RUN}`,
    });

    const [merchant] = await db
      .insert(merchants)
      .values({
        ownerUserId: MERCHANT_OWNER,
        businessName: `Lifecycle Test Store ${RUN}`,
        slug: `lifecycle-test-${RUN}`,
        email: `${MERCHANT_OWNER}@trustpay.test`,
        currency: "USD",
        status: "active",
        feeBps: 290,
        feeFixedMinor: 30,
        payoutWalletId: merchantOwnerUsd,
      })
      .onConflictDoNothing({ target: merchants.slug })
      .returning({ id: merchants.id });
    merchantId =
      merchant?.id ??
      (
        await db
          .select({ id: merchants.id })
          .from(merchants)
          .where(eq(merchants.slug, `lifecycle-test-${RUN}`))
          .limit(1)
      )[0]!.id;

    // Force system-wallet lookups to this suite's throwaway wallets so test
    // postings (and cleanup) never touch the seeded system wallets.
    const realDirectory = adaptersModule.createDrizzleLifecycleDirectory(db);
    const testSystemWallets: Record<string, string> = {
      "clearing:USD": clearingUsd,
      "fee_revenue:USD": feeUsd,
    };
    const directory = {
      ...realDirectory,
      findSystemWalletId: async (systemKind: string, currency: string) =>
        testSystemWallets[`${systemKind}:${currency}`] ??
        (await realDirectory.findSystemWalletId(systemKind, currency)),
    };
    const service = lifecycleModule.createLifecycleService({
      database: db,
      ledger: ledger as never,
      risk: {
        evaluate: async () => ({ decision: "allow" as const, score: 0, ruleHits: [] }),
      } as never,
      audit: ledger,
      directory,
      notifier: {
        async publishToUser(input) {
          notifications.push({ userId: input.userId, kind: input.kind });
        },
      },
    });
    harness = { service, ledger, buyerUsd, sellerUsd, merchantOwnerUsd, clearingUsd, feeUsd };

    await ledger.postTransaction({
      kind: "topup",
      currency: "USD",
      idempotencyKey: `test-lifecycle-topup-${RUN}`,
      entries: [
        { walletId: clearingUsd, amountMinor: -200_000, currency: "USD" },
        { walletId: buyerUsd, amountMinor: 200_000, currency: "USD" },
      ],
    });
  } catch {
    dbModule = null;
    ledgerModule = null;
    lifecycleModule = null;
    adaptersModule = null;
    harness = null;
  }
});

afterAll(async () => {
  if (!dbModule) return;
  const {
    db,
    disputes,
    ledgerTransactions,
    merchants,
    recurringPayments,
    refunds,
    transfers,
    userProfiles,
    users,
    wallets,
    walletHolds,
  } = dbModule;
  const { inArray, or, sql } = await import("drizzle-orm");
  // FK order: disputes -> refunds -> recurring -> transfers -> ledger
  // transactions (entries cascade) -> holds -> merchants -> wallets ->
  // profiles -> users. Only this suite's throwaway ids/keys are touched.
  const refundRows = await db
    .select({ id: refunds.id })
    .from(refunds)
    .where(inArray(refunds.requesterUserId, TEST_USERS));
  const transferRows = await db
    .select({ id: transfers.id })
    .from(transfers)
    .where(
      or(
        inArray(transfers.senderUserId, TEST_USERS),
        inArray(transfers.recipientUserId, TEST_USERS),
      ),
    );
  const holdRows =
    createdWalletIds.length > 0
      ? await db
          .select({ id: walletHolds.id })
          .from(walletHolds)
          .where(inArray(walletHolds.walletId, createdWalletIds))
      : [];
  await db
    .delete(disputes)
    .where(
      or(inArray(disputes.openedByUserId, TEST_USERS), inArray(disputes.againstUserId, TEST_USERS)),
    );
  await db.delete(refunds).where(inArray(refunds.requesterUserId, TEST_USERS));
  await db.delete(recurringPayments).where(inArray(recurringPayments.payerUserId, TEST_USERS));
  await db
    .delete(transfers)
    .where(
      or(
        inArray(transfers.senderUserId, TEST_USERS),
        inArray(transfers.recipientUserId, TEST_USERS),
      ),
    );
  const referenceIds = [
    ...refundRows.map((r) => r.id),
    ...transferRows.map((r) => r.id),
    ...holdRows.map((r) => r.id),
  ];
  await db
    .delete(ledgerTransactions)
    .where(sql`${ledgerTransactions.idempotencyKey} like 'test-lifecycle-%'`);
  if (referenceIds.length > 0) {
    await db
      .delete(ledgerTransactions)
      .where(inArray(ledgerTransactions.referenceId, referenceIds));
  }
  if (createdWalletIds.length > 0) {
    await db.delete(walletHolds).where(inArray(walletHolds.walletId, createdWalletIds));
  }
  if (merchantId) {
    await db.delete(merchants).where(eqMerchantId(merchants, merchantId));
  }
  if (createdWalletIds.length > 0) {
    await db.delete(wallets).where(inArray(wallets.id, createdWalletIds));
  }
  await db.delete(userProfiles).where(inArray(userProfiles.userId, TEST_USERS));
  await db.delete(users).where(inArray(users.id, TEST_USERS));

  function eqMerchantId(table: typeof merchants, id: string) {
    return sql`${table.id} = ${id}`;
  }
});

async function createCompletedTransfer(input: {
  amountMinor: number;
  feeMinor: number;
  key: string;
}): Promise<string> {
  const { db, transfers } = dbModule!;
  const h = harness!;
  const [row] = await db
    .insert(transfers)
    .values({
      senderUserId: BUYER,
      recipientUserId: SELLER,
      walletFromId: h.buyerUsd,
      walletToId: h.sellerUsd,
      currency: "USD",
      amountMinor: input.amountMinor,
      feeMinor: input.feeMinor,
      netMinor: input.amountMinor - input.feeMinor,
      status: "pending",
      idempotencyKey: input.key,
    })
    .returning({ id: transfers.id });
  const entries = [
    { walletId: h.buyerUsd, amountMinor: -input.amountMinor, currency: "USD" },
    { walletId: h.sellerUsd, amountMinor: input.amountMinor - input.feeMinor, currency: "USD" },
  ];
  if (input.feeMinor > 0) {
    entries.push({ walletId: h.feeUsd, amountMinor: input.feeMinor, currency: "USD" });
  }
  const posted = await h.ledger.postTransaction({
    kind: "transfer",
    currency: "USD",
    entries,
    idempotencyKey: `transfer:${row!.id}`,
    actorUserId: BUYER,
    referenceType: "transfer",
    referenceId: row!.id,
  });
  const { eq } = await import("drizzle-orm");
  await db
    .update(transfers)
    .set({ status: "completed", ledgerTransactionId: posted.id, completedAt: new Date() })
    .where(eq(transfers.id, row!.id));
  return row!.id;
}

describe("lifecycle DB flows (local dev database)", () => {
  it("approves a partial refund with pro-rata fee reversal and enforces the captured cap", async () => {
    if (!dbModule || !harness) return;
    const h = harness;
    const transferId = await createCompletedTransfer({
      amountMinor: 10_000,
      feeMinor: 320,
      key: `test-lifecycle-transfer-main-${RUN}`,
    });
    const buyerBefore = await balanceOf(h.buyerUsd);
    const sellerBefore = await balanceOf(h.sellerUsd);
    const feeBefore = await balanceOf(h.feeUsd);

    // The seller (refund payer) cannot request; only the buyer can.
    await expect(
      h.service.requestRefund(
        { userId: SELLER },
        {
          transferId,
          amountMinor: 1000,
          currency: "USD",
          idempotencyKey: `test-lifecycle-refund-seller-${RUN}`,
        },
      ),
    ).rejects.toMatchObject({ code: "LIFECYCLE_FORBIDDEN" });

    const requested = await h.service.requestRefund(
      { userId: BUYER },
      {
        transferId,
        amountMinor: 4000,
        currency: "USD",
        reason: "Partial refund",
        idempotencyKey: `test-lifecycle-refund-partial-${RUN}`,
      },
    );
    expect(requested.status).toBe("requested");
    // Idempotent replay returns the same row.
    const replay = await h.service.requestRefund(
      { userId: BUYER },
      {
        transferId,
        amountMinor: 4000,
        currency: "USD",
        idempotencyKey: `test-lifecycle-refund-partial-${RUN}`,
      },
    );
    expect(replay.id).toBe(requested.id);

    // A second pending refund that would cross the captured cap is rejected.
    await expect(
      h.service.requestRefund(
        { userId: BUYER },
        {
          transferId,
          amountMinor: 7000,
          currency: "USD",
          idempotencyKey: `test-lifecycle-refund-overcap-${RUN}`,
        },
      ),
    ).rejects.toMatchObject({ code: "REFUND_EXCEEDS_CAPTURED" });

    const approved = await h.service.approveRefund({ userId: SELLER }, { refundId: requested.id });
    expect(approved.status).toBe("completed");
    expect(approved.feeReversalMinor).toBe(128); // floor(320 * 4000 / 10000)
    expect(await balanceOf(h.buyerUsd)).toBe(buyerBefore + 4000);
    expect(await balanceOf(h.sellerUsd)).toBe(sellerBefore - (4000 - 128));
    expect(await balanceOf(h.feeUsd)).toBe(feeBefore - 128);

    // Double approve is rejected (no double posting).
    await expect(
      h.service.approveRefund({ userId: SELLER }, { refundId: requested.id }),
    ).rejects.toMatchObject({ code: "REFUND_NOT_REVIEWABLE" });

    // Refund the remainder; total refunds now equal the captured amount.
    const rest = await h.service.requestRefund(
      { userId: BUYER },
      {
        transferId,
        amountMinor: 6000,
        currency: "USD",
        idempotencyKey: `test-lifecycle-refund-rest-${RUN}`,
      },
    );
    const restApproved = await h.service.approveRefund({ userId: SELLER }, { refundId: rest.id });
    expect(restApproved.feeReversalMinor).toBe(192); // remaining fee 320-128
    await expect(
      h.service.requestRefund(
        { userId: BUYER },
        {
          transferId,
          amountMinor: 1,
          currency: "USD",
          idempotencyKey: `test-lifecycle-refund-extra-${RUN}`,
        },
      ),
    ).rejects.toMatchObject({ code: "REFUND_EXCEEDS_CAPTURED" });
  });

  it("rejects a refund without consuming the cap, and an open dispute blocks refunds", async () => {
    if (!dbModule || !harness) return;
    const h = harness;
    const { db, disputes } = dbModule;
    const transferId = await createCompletedTransfer({
      amountMinor: 5000,
      feeMinor: 0,
      key: `test-lifecycle-transfer-second-${RUN}`,
    });
    const requested = await h.service.requestRefund(
      { userId: BUYER },
      {
        transferId,
        amountMinor: 1000,
        currency: "USD",
        idempotencyKey: `test-lifecycle-refund-reject-${RUN}`,
      },
    );
    const rejected = await h.service.rejectRefund(
      { userId: SELLER },
      { refundId: requested.id, reason: "Delivered as agreed" },
    );
    expect(rejected.status).toBe("rejected");

    // Rejected refunds do not consume the cap: a full-amount request works.
    const again = await h.service.requestRefund(
      { userId: BUYER },
      {
        transferId,
        amountMinor: 5000,
        currency: "USD",
        idempotencyKey: `test-lifecycle-refund-after-reject-${RUN}`,
      },
    );
    expect(again.status).toBe("requested");

    // An open dispute freezes refunds on the payment.
    await db.insert(disputes).values({
      transferId,
      openedByUserId: BUYER,
      againstUserId: SELLER,
      currency: "USD",
      amountMinor: 5000,
      reasonCode: "item_not_received",
      status: "open",
      idempotencyKey: `test-lifecycle-dispute-${RUN}`,
    });
    await expect(
      h.service.requestRefund(
        { userId: BUYER },
        {
          transferId,
          amountMinor: 5000,
          currency: "USD",
          idempotencyKey: `test-lifecycle-refund-disputed-${RUN}`,
        },
      ),
    ).rejects.toMatchObject({ code: "REFUND_DISPUTED" });
    await expect(
      h.service.approveRefund({ userId: SELLER }, { refundId: again.id }),
    ).rejects.toMatchObject({ code: "REFUND_DISPUTED" });
  });

  it("debits a recurring payment exactly once per run (job handler replay is safe)", async () => {
    if (!dbModule || !harness) return;
    const h = harness;
    const startAt = new Date(Date.now() - 60_000);
    const created = await h.service.createRecurring(
      { userId: BUYER },
      {
        merchantId,
        amountMinor: 1200,
        currency: "USD",
        interval: "month",
        startAt,
        idempotencyKey: `test-lifecycle-recurring-${RUN}`,
      },
    );
    expect(created.status).toBe("active");
    expect(created.feeMinor).toBe(64); // floor(1200*290/10000)=34 + 30 fixed

    const buyerBefore = await balanceOf(h.buyerUsd);
    const merchantBefore = await balanceOf(h.merchantOwnerUsd);
    const feeBefore = await balanceOf(h.feeUsd);

    const first = await h.service.executeRecurringRun(created.id, { scheduledFor: startAt });
    expect(first.run?.status).toBe("completed");
    expect(first.replayed).toBe(false);
    expect(await balanceOf(h.buyerUsd)).toBe(buyerBefore - 1200);
    expect(await balanceOf(h.merchantOwnerUsd)).toBe(merchantBefore + 1136);
    expect(await balanceOf(h.feeUsd)).toBe(feeBefore + 64);

    // Worker retry / double delivery of the same scheduled run: no re-debit.
    const replay = await h.service.executeRecurringRun(created.id, { scheduledFor: startAt });
    expect(replay.replayed).toBe(true);
    expect(replay.run?.status).toBe("completed");
    expect(await balanceOf(h.buyerUsd)).toBe(buyerBefore - 1200);

    // The next cadence slot debits a second time via the job path.
    const nextStart = first.recurring.nextRunAt!;
    const second = await h.service.executeRecurringRun(created.id, { scheduledFor: nextStart });
    expect(second.run?.status).toBe("completed");
    expect(await balanceOf(h.buyerUsd)).toBe(buyerBefore - 2400);
    const runs = await h.service.listRecurringRuns({ userId: BUYER }, created.id);
    expect(runs.filter((r) => r.status === "completed")).toHaveLength(2);
  });

  it("records a failed run + notification on insufficient balance and honors pause/cancel", async () => {
    if (!dbModule || !harness) return;
    const h = harness;
    const startAt = new Date(Date.now() - 60_000);
    const big = await h.service.createRecurring(
      { userId: BUYER },
      {
        merchantId,
        amountMinor: 999_999,
        currency: "USD",
        interval: "month",
        startAt,
        idempotencyKey: `test-lifecycle-recurring-big-${RUN}`,
      },
    );
    const buyerBefore = await balanceOf(h.buyerUsd);
    const notifiedBefore = notifications.filter((n) => n.kind === "recurring.failed").length;
    const failed = await h.service.executeRecurringRun(big.id, { scheduledFor: startAt });
    expect(failed.run?.status).toBe("failed");
    expect(failed.run?.reason).toBe("insufficient_funds");
    expect(await balanceOf(h.buyerUsd)).toBe(buyerBefore);
    expect(notifications.filter((n) => n.kind === "recurring.failed").length).toBeGreaterThan(
      notifiedBefore,
    );

    const pausable = await h.service.createRecurring(
      { userId: BUYER },
      {
        merchantId,
        amountMinor: 500,
        currency: "USD",
        interval: "week",
        startAt,
        idempotencyKey: `test-lifecycle-recurring-pause-${RUN}`,
      },
    );
    const paused = await h.service.pauseRecurring({ userId: BUYER }, pausable.id);
    expect(paused.status).toBe("paused");
    const skipped = await h.service.executeRecurringRun(pausable.id, { scheduledFor: startAt });
    expect(skipped.skipped).toBe(true);
    const resumed = await h.service.resumeRecurring({ userId: BUYER }, pausable.id);
    expect(resumed.status).toBe("active");
    const cancelled = await h.service.cancelRecurring({ userId: BUYER }, pausable.id);
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.nextRunAt).toBeNull();
  });

  it("auto-releases an expired escrow hold but never a risk hold", async () => {
    if (!dbModule || !harness) return;
    const h = harness;
    const { db, transfers } = dbModule;
    const { eq } = await import("drizzle-orm");

    const makeHeldTransfer = async (suffix: string, reason: string) => {
      const [row] = await db
        .insert(transfers)
        .values({
          senderUserId: BUYER,
          recipientUserId: SELLER,
          walletFromId: h.buyerUsd,
          walletToId: h.sellerUsd,
          currency: "USD",
          amountMinor: 2500,
          feeMinor: 0,
          netMinor: 2500,
          status: "held",
          idempotencyKey: `test-lifecycle-escrow-${suffix}-${RUN}`,
        })
        .returning({ id: transfers.id });
      await h.ledger.createHold({
        walletId: h.buyerUsd,
        amountMinor: 2500,
        currency: "USD",
        reason,
        idempotencyKey: `transfer-hold:${row!.id}`,
        expiresAt: new Date(Date.now() - 1000),
        actorUserId: BUYER,
      });
      return row!.id;
    };

    const escrowTransferId = await makeHeldTransfer("timeout", "transfer_escrow");
    const riskTransferId = await makeHeldTransfer("risk", "risk_hold");
    const sellerBefore = await balanceOf(h.sellerUsd);

    const sweep = await h.service.sweepExpiredEscrowHolds({ now: new Date() });
    expect(sweep.released).toBeGreaterThanOrEqual(1);
    const [escrowRow] = await db
      .select({ status: transfers.status })
      .from(transfers)
      .where(eq(transfers.id, escrowTransferId));
    expect(escrowRow?.status).toBe("completed");
    expect(await balanceOf(h.sellerUsd)).toBe(sellerBefore + 2500);
    const [riskRow] = await db
      .select({ status: transfers.status })
      .from(transfers)
      .where(eq(transfers.id, riskTransferId));
    expect(riskRow?.status).toBe("held");

    // Second sweep is a no-op for the released hold.
    const again = await h.service.sweepExpiredEscrowHolds({ now: new Date() });
    expect(again.released).toBe(0);
  });
});
