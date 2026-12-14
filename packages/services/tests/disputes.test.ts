import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import {
  canPartyContribute,
  canTransitionDispute,
  computeResolutionPlan,
  isWithinEligibilityWindow,
} from "../src/disputes/pure";

// Pure policy runs everywhere. The DB-gated suite loads `@repo/database` +
// services lazily and self-skips without a local database. Run it for real:
//   bun --env-file=.env.local --conditions=react-server test packages/services/tests/disputes.test.ts
// DB tests use throwaway users/wallets only and never touch seeded wallets.

describe("disputes pure policy", () => {
  it("enforces the state machine", () => {
    expect(canTransitionDispute("open", "under_review")).toBe(true);
    expect(canTransitionDispute("open", "resolved")).toBe(true);
    expect(canTransitionDispute("open", "withdrawn")).toBe(true);
    expect(canTransitionDispute("under_review", "resolved")).toBe(true);
    expect(canTransitionDispute("under_review", "withdrawn")).toBe(false);
    expect(canTransitionDispute("under_review", "under_review")).toBe(false);
    expect(canTransitionDispute("resolved", "under_review")).toBe(false);
    expect(canTransitionDispute("resolved", "resolved")).toBe(false);
    expect(canTransitionDispute("withdrawn", "open")).toBe(false);
    expect(canPartyContribute("open")).toBe(true);
    expect(canPartyContribute("under_review")).toBe(false);
    expect(canPartyContribute("resolved")).toBe(false);
  });

  it("applies the 180-day eligibility window", () => {
    const now = new Date("2026-06-01T00:00:00Z");
    expect(isWithinEligibilityWindow(new Date("2026-05-01T00:00:00Z"), now)).toBe(true);
    expect(isWithinEligibilityWindow(new Date("2025-01-01T00:00:00Z"), now)).toBe(false);
    expect(isWithinEligibilityWindow(null, now)).toBe(false);
    expect(isWithinEligibilityWindow(new Date("2026-06-02T00:00:00Z"), now)).toBe(false);
  });

  it("plans a transfer buyer refund grossed up from payee + fee wallets", () => {
    const plan = computeResolutionPlan({
      grossMinor: 10_000,
      feeMinor: 300,
      disputeAmountMinor: 10_000,
      resolution: "resolved_buyer",
      escrowBacked: false,
    });
    expect(plan.legs).toEqual([
      { role: "payee", amountMinor: -9700 },
      { role: "fee_revenue", amountMinor: -300 },
      { role: "buyer", amountMinor: 10_000 },
    ]);
    expect(plan.buyerAmountMinor).toBe(10_000);
  });

  it("plans no posting for a transfer seller win (funds already delivered)", () => {
    const plan = computeResolutionPlan({
      grossMinor: 5000,
      feeMinor: 0,
      disputeAmountMinor: 5000,
      resolution: "resolved_seller",
      escrowBacked: false,
    });
    expect(plan.legs).toEqual([]);
  });

  it("plans escrow release to seller and escrow refund to buyer", () => {
    const release = computeResolutionPlan({
      grossMinor: 10_000,
      feeMinor: 320,
      disputeAmountMinor: 10_000,
      resolution: "resolved_seller",
      escrowBacked: true,
    });
    expect(release.legs).toEqual([
      { role: "escrow", amountMinor: -9680 },
      { role: "seller", amountMinor: 9680 },
    ]);
    const refund = computeResolutionPlan({
      grossMinor: 10_000,
      feeMinor: 320,
      disputeAmountMinor: 10_000,
      resolution: "resolved_buyer",
      escrowBacked: true,
    });
    expect(refund.legs).toEqual([
      { role: "escrow", amountMinor: -9680 },
      { role: "fee_revenue", amountMinor: -320 },
      { role: "buyer", amountMinor: 10_000 },
    ]);
  });

  it("plans splits and rejects invalid split amounts", () => {
    const escrowSplit = computeResolutionPlan({
      grossMinor: 5000,
      feeMinor: 0,
      disputeAmountMinor: 5000,
      resolution: "split",
      buyerAmountMinor: 2000,
      escrowBacked: true,
    });
    expect(escrowSplit.legs).toEqual([
      { role: "escrow", amountMinor: -2000 },
      { role: "buyer", amountMinor: 2000 },
      { role: "escrow", amountMinor: -3000 },
      { role: "seller", amountMinor: 3000 },
    ]);
    const transferSplit = computeResolutionPlan({
      grossMinor: 5000,
      feeMinor: 0,
      disputeAmountMinor: 5000,
      resolution: "split",
      buyerAmountMinor: 2000,
      escrowBacked: false,
    });
    // Seller share stays in the payee wallet; only the buyer leg moves.
    expect(transferSplit.legs).toEqual([
      { role: "payee", amountMinor: -2000 },
      { role: "buyer", amountMinor: 2000 },
    ]);
    expect(() =>
      computeResolutionPlan({
        grossMinor: 5000,
        feeMinor: 0,
        disputeAmountMinor: 5000,
        resolution: "split",
        escrowBacked: true,
      }),
    ).toThrow();
    expect(() =>
      computeResolutionPlan({
        grossMinor: 5000,
        feeMinor: 0,
        disputeAmountMinor: 5000,
        resolution: "split",
        buyerAmountMinor: 5000,
        escrowBacked: true,
      }),
    ).toThrow();
    expect(() =>
      computeResolutionPlan({
        grossMinor: 5000,
        feeMinor: 0,
        disputeAmountMinor: 6000,
        resolution: "resolved_buyer",
        escrowBacked: false,
      }),
    ).toThrow();
  });
});

type DbModule = typeof import("@repo/database");
type LedgerModule = typeof import("../src/ledger/service");
type DisputesModule = typeof import("../src/disputes/service");
type AdaptersModule = typeof import("../src/disputes/adapters");

let dbModule: DbModule | null = null;
let ledgerModule: LedgerModule | null = null;
let disputesModule: DisputesModule | null = null;
let adaptersModule: AdaptersModule | null = null;

const RUN = `t${Date.now()}`;
const BUYER = `test_disputes_buyer_${RUN}`;
const SELLER = `test_disputes_seller_${RUN}`;
const STRANGER = `test_disputes_stranger_${RUN}`;
const ADMIN = `test_disputes_admin_${RUN}`;
const createdWalletIds: string[] = [];
const notifications: Array<{ userId: string; kind: string }> = [];

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    ledgerModule = (await import("../src/ledger/service")) as LedgerModule;
    disputesModule = (await import("../src/disputes/service")) as DisputesModule;
    adaptersModule = (await import("../src/disputes/adapters")) as AdaptersModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);
  } catch {
    dbModule = null;
    ledgerModule = null;
    disputesModule = null;
    adaptersModule = null;
  }
});

afterAll(async () => {
  if (!dbModule) return;
  const { sql, inArray, or } = await import("drizzle-orm");
  const {
    checkoutSessions,
    disputes,
    ledgerTransactions,
    merchants,
    transfers,
    userProfiles,
    users,
    wallets,
    walletHolds,
  } = dbModule;
  const testUsers = [BUYER, SELLER, STRANGER, ADMIN];
  // FK order: disputes (events cascade) -> checkouts/merchants -> transfers
  // -> ledger transactions -> holds -> wallets -> profiles -> users.
  const disputeRows = await dbModule.db
    .select({ id: disputes.id })
    .from(disputes)
    .where(
      or(inArray(disputes.openedByUserId, testUsers), inArray(disputes.againstUserId, testUsers)),
    );
  const disputeIds = disputeRows.map((r) => r.id);
  await dbModule.db
    .delete(disputes)
    .where(
      or(inArray(disputes.openedByUserId, testUsers), inArray(disputes.againstUserId, testUsers)),
    );
  await dbModule.db
    .delete(checkoutSessions)
    .where(or(inArray(checkoutSessions.payerUserId, testUsers)));
  const merchantRows = await dbModule.db
    .select({ id: merchants.id })
    .from(merchants)
    .where(inArray(merchants.ownerUserId, testUsers));
  if (merchantRows.length > 0) {
    await dbModule.db.delete(merchants).where(
      inArray(
        merchants.id,
        merchantRows.map((r) => r.id),
      ),
    );
  }
  await dbModule.db
    .delete(transfers)
    .where(
      or(inArray(transfers.senderUserId, testUsers), inArray(transfers.recipientUserId, testUsers)),
    );
  await dbModule.db
    .delete(ledgerTransactions)
    .where(sql`${ledgerTransactions.idempotencyKey} like 'test-disputes-%'`);
  if (disputeIds.length > 0) {
    await dbModule.db
      .delete(ledgerTransactions)
      .where(inArray(ledgerTransactions.referenceId, disputeIds));
  }
  if (createdWalletIds.length > 0) {
    await dbModule.db.delete(walletHolds).where(inArray(walletHolds.walletId, createdWalletIds));
    await dbModule.db.delete(wallets).where(inArray(wallets.id, createdWalletIds));
  }
  await dbModule.db.delete(userProfiles).where(inArray(userProfiles.userId, testUsers));
  await dbModule.db.delete(users).where(inArray(users.id, testUsers));
});

interface Harness {
  service: ReturnType<DisputesModule["createDisputesService"]>;
  ledger: ReturnType<LedgerModule["createLedgerService"]>;
  buyerUsd: string;
  sellerUsd: string;
  clearingUsd: string;
  escrowUsd: string;
  feeUsd: string;
}

const buyerActor = { userId: BUYER };
const sellerActor = { userId: SELLER };
const strangerActor = { userId: STRANGER };
const adminActor = { userId: ADMIN, role: "admin" };

async function setup(riskDecision: "allow" | "block" = "allow"): Promise<Harness> {
  const { db, users, userProfiles, wallets } = dbModule!;
  const { and, eq, sql } = await import("drizzle-orm");
  const ledger = ledgerModule!.createLedgerService();

  const ensureUser = async (id: string, username: string, role: string) => {
    await db
      .insert(users)
      .values({ id, name: username, email: `${id}@trustpay.test`, emailVerified: true, role })
      .onConflictDoNothing();
    await db
      .insert(userProfiles)
      .values({ userId: id, username, displayName: username })
      .onConflictDoNothing();
  };
  await ensureUser(BUYER, `dbuyer${RUN}`, "user");
  await ensureUser(SELLER, `dseller${RUN}`, "user");
  await ensureUser(STRANGER, `dstranger${RUN}`, "user");
  await ensureUser(ADMIN, `dadmin${RUN}`, "admin");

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
            : sql`${wallets.ownerUserId} is null`,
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
    label: `test disputes buyer USD ${RUN}`,
  });
  const sellerUsd = await makeWallet({
    ownerUserId: SELLER,
    kind: "user",
    label: `test disputes seller USD ${RUN}`,
  });
  const clearingUsd = await makeWallet({
    ownerUserId: null,
    kind: "system",
    systemKind: "clearing",
    label: `test disputes clearing USD ${RUN}`,
  });
  const escrowUsd = await makeWallet({
    ownerUserId: null,
    kind: "system",
    systemKind: "escrow",
    label: `test disputes escrow USD ${RUN}`,
  });
  const feeUsd = await makeWallet({
    ownerUserId: null,
    kind: "system",
    systemKind: "fee_revenue",
    label: `test disputes fee USD ${RUN}`,
  });

  const realDirectory = adaptersModule!.createDrizzleDisputeDirectory(db);
  const directory = {
    ...realDirectory,
    findSystemWalletId: async (systemKind: string, currency: string) => {
      if (currency !== "USD") return realDirectory.findSystemWalletId(systemKind, currency);
      if (systemKind === "escrow") return escrowUsd;
      if (systemKind === "fee_revenue") return feeUsd;
      if (systemKind === "clearing") return clearingUsd;
      return realDirectory.findSystemWalletId(systemKind, currency);
    },
  };

  const service = disputesModule!.createDisputesService({
    ledger: ledger as never,
    risk: {
      evaluate: async () => ({
        decision: riskDecision,
        score: 0,
        ruleHits: [],
      }),
    },
    audit: ledger,
    directory,
    notifier: {
      publishToUser: async (input: { userId: string; kind: string }) => {
        notifications.push({ userId: input.userId, kind: input.kind });
      },
    },
  });
  return { service, ledger, buyerUsd, sellerUsd, clearingUsd, escrowUsd, feeUsd };
}

let transferCounter = 0;

async function seedCompletedTransfer(
  h: Harness,
  opts: { amountMinor: number; feeMinor: number; status?: string },
): Promise<string> {
  const { db, transfers } = dbModule!;
  transferCounter += 1;
  const n = transferCounter;
  const fundKey = `test-disputes-topup-${RUN}-${n}`;
  await h.ledger.postTransaction({
    kind: "topup",
    currency: "USD",
    idempotencyKey: fundKey,
    entries: [
      { walletId: h.clearingUsd, amountMinor: -opts.amountMinor, currency: "USD" },
      { walletId: h.buyerUsd, amountMinor: opts.amountMinor, currency: "USD" },
    ],
  });
  const netMinor = opts.amountMinor - opts.feeMinor;
  const entries = [
    { walletId: h.buyerUsd, amountMinor: -opts.amountMinor, currency: "USD" },
    { walletId: h.sellerUsd, amountMinor: netMinor, currency: "USD" },
  ];
  if (opts.feeMinor > 0) {
    entries.push({ walletId: h.feeUsd, amountMinor: opts.feeMinor, currency: "USD" });
  }
  const posted = await h.ledger.postTransaction({
    kind: "transfer",
    currency: "USD",
    idempotencyKey: `test-disputes-transfer-${RUN}-${n}`,
    entries,
  });
  const [row] = await db
    .insert(transfers)
    .values({
      senderUserId: BUYER,
      recipientUserId: SELLER,
      walletFromId: h.buyerUsd,
      walletToId: h.sellerUsd,
      currency: "USD",
      amountMinor: opts.amountMinor,
      feeMinor: opts.feeMinor,
      netMinor,
      status: opts.status ?? "completed",
      idempotencyKey: `test-disputes-transfer-row-${RUN}-${n}`,
      ledgerTransactionId: posted.id,
      completedAt: new Date(),
    })
    .returning({ id: transfers.id });
  return row!.id;
}

async function seedPaidCheckout(
  h: Harness,
  opts: { amountMinor: number; feeMinor: number },
): Promise<{ checkoutId: string; merchantId: string }> {
  const { db, checkoutSessions, merchants } = dbModule!;
  transferCounter += 1;
  const n = transferCounter;
  const slug = `test-disputes-merchant-${RUN}-${n}`;
  const { eq: eqOp } = await import("drizzle-orm");
  const [existingMerchant] = await db
    .select({ id: merchants.id, payoutWalletId: merchants.payoutWalletId })
    .from(merchants)
    .where(eqOp(merchants.ownerUserId, SELLER))
    .limit(1);
  const [merchant] = existingMerchant
    ? [
        {
          id: existingMerchant.id,
        },
      ]
    : await db
        .insert(merchants)
        .values({
          ownerUserId: SELLER,
          businessName: `Test Merchant ${RUN} ${n}`,
          slug,
          email: `${slug}@trustpay.test`,
          currency: "USD",
          status: "active",
          payoutWalletId: h.sellerUsd,
        })
        .returning({ id: merchants.id });
  await h.ledger.postTransaction({
    kind: "topup",
    currency: "USD",
    idempotencyKey: `test-disputes-topup-${RUN}-${n}`,
    entries: [
      { walletId: h.clearingUsd, amountMinor: -opts.amountMinor, currency: "USD" },
      { walletId: h.buyerUsd, amountMinor: opts.amountMinor, currency: "USD" },
    ],
  });
  const netMinor = opts.amountMinor - opts.feeMinor;
  const posted = await h.ledger.postTransaction({
    kind: "checkout",
    currency: "USD",
    idempotencyKey: `test-disputes-checkout-${RUN}-${n}`,
    entries: [
      { walletId: h.buyerUsd, amountMinor: -opts.amountMinor, currency: "USD" },
      { walletId: h.escrowUsd, amountMinor: netMinor, currency: "USD" },
      ...(opts.feeMinor > 0
        ? [{ walletId: h.feeUsd, amountMinor: opts.feeMinor, currency: "USD" }]
        : []),
    ],
  });
  const [row] = await db
    .insert(checkoutSessions)
    .values({
      merchantId: merchant!.id,
      payerUserId: BUYER,
      currency: "USD",
      amountMinor: opts.amountMinor,
      feeMinor: opts.feeMinor,
      netMinor,
      status: "paid",
      idempotencyKey: `test-disputes-checkout-row-${RUN}-${n}`,
      ledgerTransactionId: posted.id,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      paidAt: new Date(),
    })
    .returning({ id: checkoutSessions.id });
  return { checkoutId: row!.id, merchantId: merchant!.id };
}

describe("disputes DB flows (local dev database)", () => {
  it("opens a dispute, accepts party evidence, escalates, and refunds the buyer (transfer)", async () => {
    if (!dbModule) return;
    const h = await setup();
    const transferId = await seedCompletedTransfer(h, { amountMinor: 6500, feeMinor: 0 });
    const before = notifications.length;

    const dispute = await h.service.openDispute(buyerActor, {
      transferId,
      amountMinor: 6500,
      currency: "USD",
      reasonCode: "product_not_received",
      details: "Hoodie never arrived",
      idempotencyKey: `test-disputes-open-${RUN}-a`,
    });
    expect(dispute.status).toBe("open");
    expect(dispute.againstUserId).toBe(SELLER);
    expect(
      notifications.slice(before).some((n) => n.userId === SELLER && n.kind === "dispute.opened"),
    ).toBe(true);

    // Duplicate dispute on the same payment is rejected.
    await expect(
      h.service.openDispute(buyerActor, {
        transferId,
        amountMinor: 6500,
        currency: "USD",
        reasonCode: "duplicate",
        idempotencyKey: `test-disputes-open-${RUN}-b`,
      }),
    ).rejects.toMatchObject({ code: "DISPUTE_ALREADY_OPEN" });

    // Idempotent replay returns the same dispute.
    const replay = await h.service.openDispute(buyerActor, {
      transferId,
      amountMinor: 6500,
      currency: "USD",
      reasonCode: "product_not_received",
      idempotencyKey: `test-disputes-open-${RUN}-a`,
    });
    expect(replay.id).toBe(dispute.id);

    // Evidence only by parties; seller may add evidence while open.
    await expect(
      h.service.submitEvidence(strangerActor, dispute.id, { body: "stranger" }),
    ).rejects.toMatchObject({ code: "DISPUTE_FORBIDDEN" });
    const sellerEvidence = await h.service.submitEvidence(sellerActor, dispute.id, {
      body: "Tracking shows delivery",
      evidenceUrl: "https://trustpay.test/evidence/tracking.jpg",
    });
    expect(sellerEvidence.eventType).toBe("evidence_submitted");
    const buyerEvidence = await h.service.submitEvidence(buyerActor, dispute.id, {
      body: "Photo of empty box",
      evidenceUrl: "https://trustpay.test/evidence/photo.jpg",
    });
    expect(buyerEvidence.actorKind).toBe("buyer");

    // Strangers cannot read the dispute (ownership isolation).
    await expect(h.service.getDispute(strangerActor, dispute.id)).rejects.toMatchObject({
      code: "DISPUTE_FORBIDDEN",
    });

    // Escalate closes party evidence.
    const escalated = await h.service.escalateDispute(sellerActor, dispute.id, "Please review");
    expect(escalated.status).toBe("under_review");
    await expect(
      h.service.submitEvidence(buyerActor, dispute.id, { body: "too late" }),
    ).rejects.toMatchObject({ code: "DISPUTE_INVALID_TRANSITION" });

    // Only admins resolve.
    await expect(
      h.service.resolveDispute(buyerActor, dispute.id, { resolution: "resolved_buyer" }),
    ).rejects.toMatchObject({ code: "DISPUTE_FORBIDDEN" });

    const buyerBefore = (await h.ledger.getBalance(h.buyerUsd)).balanceMinor;
    const sellerBefore = (await h.ledger.getBalance(h.sellerUsd)).balanceMinor;
    const resolved = await h.service.resolveDispute(adminActor, dispute.id, {
      resolution: "resolved_buyer",
      resolutionNote: "Buyer refunded: no delivery proof",
    });
    expect(resolved.status).toBe("resolved");
    expect(resolved.resolution).toBe("resolved_buyer");
    expect(resolved.ledgerTransactionId).not.toBeNull();
    expect((await h.ledger.getBalance(h.buyerUsd)).balanceMinor).toBe(buyerBefore + 6500);
    expect((await h.ledger.getBalance(h.sellerUsd)).balanceMinor).toBe(sellerBefore - 6500);

    // Resolved disputes are terminal.
    await expect(
      h.service.resolveDispute(adminActor, dispute.id, { resolution: "resolved_seller" }),
    ).rejects.toMatchObject({ code: "DISPUTE_INVALID_TRANSITION" });
    await expect(h.service.escalateDispute(adminActor, dispute.id)).rejects.toMatchObject({
      code: "DISPUTE_INVALID_TRANSITION",
    });

    const events = await h.service.listDisputeEvents(buyerActor, dispute.id, { limit: 50 });
    expect(events.items.map((e) => e.eventType)).toContain("opened");
    expect(events.items.map((e) => e.eventType)).toContain("evidence_submitted");
    expect(events.items.map((e) => e.eventType)).toContain("escalated_to_review");
    expect(events.items.map((e) => e.eventType)).toContain("resolved");
  });

  it("rejects disputes on incomplete payments, wrong payer, and amounts over the payment", async () => {
    if (!dbModule) return;
    const h = await setup();
    const pendingTransfer = await seedCompletedTransfer(h, {
      amountMinor: 1000,
      feeMinor: 0,
      status: "pending",
    });
    await expect(
      h.service.openDispute(buyerActor, {
        transferId: pendingTransfer,
        amountMinor: 1000,
        currency: "USD",
        reasonCode: "fraud",
      }),
    ).rejects.toMatchObject({ code: "DISPUTE_PAYMENT_NOT_ELIGIBLE" });

    const completed = await seedCompletedTransfer(h, { amountMinor: 2000, feeMinor: 0 });
    await expect(
      h.service.openDispute(sellerActor, {
        transferId: completed,
        amountMinor: 2000,
        currency: "USD",
        reasonCode: "fraud",
      }),
    ).rejects.toMatchObject({ code: "DISPUTE_FORBIDDEN" });
    await expect(
      h.service.openDispute(buyerActor, {
        transferId: completed,
        amountMinor: 2001,
        currency: "USD",
        reasonCode: "fraud",
      }),
    ).rejects.toMatchObject({ code: "DISPUTE_INVALID_AMOUNT" });
  });

  it("withdraws an open dispute and allows a fresh dispute afterwards", async () => {
    if (!dbModule) return;
    const h = await setup();
    const transferId = await seedCompletedTransfer(h, { amountMinor: 1500, feeMinor: 0 });
    const dispute = await h.service.openDispute(buyerActor, {
      transferId,
      amountMinor: 1500,
      currency: "USD",
      reasonCode: "not_as_described",
      idempotencyKey: `test-disputes-open-${RUN}-w`,
    });
    await expect(h.service.withdrawDispute(sellerActor, dispute.id)).rejects.toMatchObject({
      code: "DISPUTE_FORBIDDEN",
    });
    const withdrawn = await h.service.withdrawDispute(buyerActor, dispute.id, "Seller resent it");
    expect(withdrawn.status).toBe("withdrawn");
    const reopened = await h.service.openDispute(buyerActor, {
      transferId,
      amountMinor: 1500,
      currency: "USD",
      reasonCode: "not_as_described",
      idempotencyKey: `test-disputes-open-${RUN}-w2`,
    });
    expect(reopened.status).toBe("open");
    expect(reopened.id).not.toBe(dispute.id);
  });

  it("releases escrow to the seller on a checkout seller win", async () => {
    if (!dbModule) return;
    const h = await setup();
    const { checkoutId } = await seedPaidCheckout(h, { amountMinor: 10_000, feeMinor: 320 });
    const dispute = await h.service.openDispute(buyerActor, {
      checkoutSessionId: checkoutId,
      amountMinor: 10_000,
      currency: "USD",
      reasonCode: "product_not_received",
      idempotencyKey: `test-disputes-open-${RUN}-c`,
    });
    expect(dispute.merchantId).not.toBeNull();
    const escrowBefore = (await h.ledger.getBalance(h.escrowUsd)).balanceMinor;
    const sellerBefore = (await h.ledger.getBalance(h.sellerUsd)).balanceMinor;
    const resolved = await h.service.resolveDispute(adminActor, dispute.id, {
      resolution: "resolved_seller",
      resolutionNote: "Delivery confirmed",
    });
    expect(resolved.resolution).toBe("resolved_seller");
    expect((await h.ledger.getBalance(h.escrowUsd)).balanceMinor).toBe(escrowBefore - 9680);
    expect((await h.ledger.getBalance(h.sellerUsd)).balanceMinor).toBe(sellerBefore + 9680);
  });

  it("refunds a checkout buyer from escrow plus the fee slice", async () => {
    if (!dbModule) return;
    const h = await setup();
    const { checkoutId } = await seedPaidCheckout(h, { amountMinor: 8000, feeMinor: 262 });
    const dispute = await h.service.openDispute(buyerActor, {
      checkoutSessionId: checkoutId,
      amountMinor: 8000,
      currency: "USD",
      reasonCode: "duplicate",
      idempotencyKey: `test-disputes-open-${RUN}-f`,
    });
    const buyerBefore = (await h.ledger.getBalance(h.buyerUsd)).balanceMinor;
    const escrowBefore = (await h.ledger.getBalance(h.escrowUsd)).balanceMinor;
    const feeBefore = (await h.ledger.getBalance(h.feeUsd)).balanceMinor;
    await h.service.resolveDispute(adminActor, dispute.id, {
      resolution: "resolved_buyer",
      resolutionNote: "Duplicate charge",
    });
    expect((await h.ledger.getBalance(h.buyerUsd)).balanceMinor).toBe(buyerBefore + 8000);
    expect((await h.ledger.getBalance(h.escrowUsd)).balanceMinor).toBe(escrowBefore - 7738);
    expect((await h.ledger.getBalance(h.feeUsd)).balanceMinor).toBe(feeBefore - 262);
  });

  it("blocks dispute opening when risk blocks", async () => {
    if (!dbModule) return;
    const h = await setup("block");
    const transferId = await seedCompletedTransfer(h, { amountMinor: 900, feeMinor: 0 });
    await expect(
      h.service.openDispute(buyerActor, {
        transferId,
        amountMinor: 900,
        currency: "USD",
        reasonCode: "fraud",
      }),
    ).rejects.toMatchObject({ code: "DISPUTE_RISK_BLOCKED" });
  });
});
