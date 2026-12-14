import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import {
  computeMerchantFee,
  invoiceNumberForSequence,
  isAbovePayoutThreshold,
  productPaymentLinkSlug,
  validateFeeSchedule,
} from "../src/merchant/pure";

// Pure policy runs everywhere: `bun test packages/services/tests/merchant.test.ts`.
// The DB-gated suite loads `@repo/database` + services lazily and self-skips
// when no local database is configured. Run it for real with:
//   bun --env-file=.env.local --conditions=react-server test packages/services/tests/merchant.test.ts

describe("merchant pure fee policy", () => {
  it("applies bps (ceil) + fixed fee and splits gross -> net", () => {
    // Default schedule 290 bps + 30: $100.00 -> fee 290 + 30 = 320.
    expect(computeMerchantFee({ amountMinor: 10_000, feeBps: 290, feeFixedMinor: 30 })).toEqual({
      amountMinor: 10_000,
      feeMinor: 320,
      netMinor: 9680,
    });
    // Seed invoice: $49.00 -> ceil(142.1) = 143 + 30 = 173.
    expect(computeMerchantFee({ amountMinor: 4900, feeBps: 290, feeFixedMinor: 30 })).toEqual({
      amountMinor: 4900,
      feeMinor: 173,
      netMinor: 4727,
    });
    // Zero schedule is free.
    expect(computeMerchantFee({ amountMinor: 1234, feeBps: 0, feeFixedMinor: 0 })).toEqual({
      amountMinor: 1234,
      feeMinor: 0,
      netMinor: 1234,
    });
  });

  it("never lets the fee consume the whole amount (tiny-amount boundary)", () => {
    expect(computeMerchantFee({ amountMinor: 1, feeBps: 290, feeFixedMinor: 30 })).toEqual({
      amountMinor: 1,
      feeMinor: 0,
      netMinor: 1,
    });
    expect(computeMerchantFee({ amountMinor: 10, feeBps: 290, feeFixedMinor: 30 })).toEqual({
      amountMinor: 10,
      feeMinor: 9,
      netMinor: 1,
    });
    // 100% bps still leaves 1 minor unit net.
    const maxed = computeMerchantFee({
      amountMinor: 1_000_000,
      feeBps: 10_000,
      feeFixedMinor: 0,
    });
    expect(maxed.feeMinor).toBe(999_999);
    expect(maxed.netMinor).toBe(1);
  });

  it("stays exact for very large amounts (BigInt bps math)", () => {
    const quote = computeMerchantFee({
      amountMinor: 900_719_925_474_000,
      feeBps: 290,
      feeFixedMinor: 30,
    });
    expect(quote.feeMinor + quote.netMinor).toBe(quote.amountMinor);
    expect(quote.netMinor).toBeGreaterThan(0);
  });

  it("validates fee schedules and the payout threshold", () => {
    expect(() => validateFeeSchedule(10_001, 0)).toThrow();
    expect(() => validateFeeSchedule(-1, 0)).toThrow();
    expect(() => validateFeeSchedule(290, -1)).toThrow();
    expect(() => computeMerchantFee({ amountMinor: 0, feeBps: 290, feeFixedMinor: 30 })).toThrow();
    expect(() =>
      computeMerchantFee({ amountMinor: 10.5, feeBps: 290, feeFixedMinor: 30 }),
    ).toThrow();
    expect(isAbovePayoutThreshold(99)).toBe(false);
    expect(isAbovePayoutThreshold(100)).toBe(true);
  });

  it("formats invoice numbers and product payment-link slugs", () => {
    expect(invoiceNumberForSequence(1)).toBe("INV-000001");
    expect(invoiceNumberForSequence(42)).toBe("INV-000042");
    expect(productPaymentLinkSlug("abc-123")).toBe("product-abc-123");
  });
});

type DbModule = typeof import("@repo/database");
type LedgerModule = typeof import("../src/ledger/service");
type MerchantModule = typeof import("../src/merchant/service");
type AdaptersModule = typeof import("../src/merchant/adapters");

let dbModule: DbModule | null = null;
let ledgerModule: LedgerModule | null = null;
let merchantModule: MerchantModule | null = null;
let adaptersModule: AdaptersModule | null = null;

const RUN = `t${Date.now()}`;
const OWNER = `test_merchant_owner_${RUN}`;
const PAYER = `test_merchant_payer_${RUN}`;
const OTHER = `test_merchant_other_${RUN}`;
const TEST_USERS = [OWNER, PAYER, OTHER];
const createdWalletIds: string[] = [];

type RiskDecision = "allow" | "block" | "hold" | "challenge";
const riskState: { decision: RiskDecision } = { decision: "allow" };
const notifications: Array<{ userId: string; kind: string }> = [];
const publishedEvents: Array<{ type: string; userId: string }> = [];

interface Harness {
  service: ReturnType<MerchantModule["createMerchantService"]>;
  ledger: ReturnType<LedgerModule["createLedgerService"]>;
  ownerUsd: string;
  payerUsd: string;
  clearingUsd: string;
  feeUsd: string;
}

let harness: Harness | null = null;
let merchantId = "";
let productId = "";
let invoice1Id = "";
let invoice1TransferId = "";

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    ledgerModule = (await import("../src/ledger/service")) as LedgerModule;
    merchantModule = (await import("../src/merchant/service")) as MerchantModule;
    adaptersModule = (await import("../src/merchant/adapters")) as AdaptersModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);
  } catch {
    dbModule = null;
    ledgerModule = null;
    merchantModule = null;
    adaptersModule = null;
  }
  if (!dbModule || !ledgerModule || !merchantModule || !adaptersModule) return;

  const { db, userProfiles, users, wallets } = dbModule;
  const { and, eq, sql } = await import("drizzle-orm");

  for (const [userId, name] of [
    [OWNER, "merchant owner"],
    [PAYER, "merchant payer"],
    [OTHER, "merchant other"],
  ] as const) {
    await db
      .insert(users)
      .values({
        id: userId,
        name,
        email: `${userId}@trustpay.test`,
        emailVerified: true,
        banned: false,
      })
      .onConflictDoNothing();
    await db
      .insert(userProfiles)
      .values({ userId, username: userId, displayName: name })
      .onConflictDoNothing();
  }

  const makeWallet = async (values: {
    ownerUserId: string | null;
    kind: string;
    systemKind?: string;
    label: string;
    currency: string;
  }): Promise<string> => {
    const [existing] = await db
      .select({ id: wallets.id })
      .from(wallets)
      .where(
        and(
          values.ownerUserId
            ? eq(wallets.ownerUserId, values.ownerUserId)
            : sql`${wallets.ownerUserId} is null`,
          eq(wallets.currency, values.currency),
          eq(wallets.label, values.label),
        ),
      )
      .limit(1);
    if (existing) return existing.id;
    const [row] = await db
      .insert(wallets)
      .values({ ...values, balanceMinor: 0, heldMinor: 0, status: "active" })
      .returning({ id: wallets.id });
    createdWalletIds.push(row!.id);
    return row!.id;
  };

  const ownerUsd = await makeWallet({
    ownerUserId: OWNER,
    kind: "user",
    label: `test merchant owner USD ${RUN}`,
    currency: "USD",
  });
  const payerUsd = await makeWallet({
    ownerUserId: PAYER,
    kind: "user",
    label: `test merchant payer USD ${RUN}`,
    currency: "USD",
  });
  const clearingUsd = await makeWallet({
    ownerUserId: null,
    kind: "system",
    systemKind: "clearing",
    label: `test merchant clearing USD ${RUN}`,
    currency: "USD",
  });
  const feeUsd = await makeWallet({
    ownerUserId: null,
    kind: "system",
    systemKind: "fee_revenue",
    label: `test merchant fee USD ${RUN}`,
    currency: "USD",
  });

  const ledger = ledgerModule.createLedgerService();
  const realDirectory = adaptersModule.createDrizzleMerchantDirectory(db);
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
  const service = merchantModule.createMerchantService({
    database: db,
    ledger: ledger as never,
    risk: {
      evaluate: async () => ({ decision: riskState.decision, score: 0, ruleHits: [] }),
    } as never,
    audit: ledger,
    directory,
    notifier: {
      async publishToUser(input) {
        notifications.push({ userId: input.userId, kind: input.kind });
      },
    },
    events: {
      async publish(event) {
        publishedEvents.push({ type: event.type, userId: event.userId });
      },
    },
  });
  harness = { service, ledger, ownerUsd, payerUsd, clearingUsd, feeUsd };

  await ledger.postTransaction({
    kind: "topup",
    currency: "USD",
    idempotencyKey: `test-merchant-topup-${RUN}`,
    entries: [
      { walletId: clearingUsd, amountMinor: -200_000, currency: "USD" },
      { walletId: payerUsd, amountMinor: 200_000, currency: "USD" },
    ],
  });
});

afterAll(async () => {
  if (!dbModule) return;
  const { sql, inArray, or, eq } = await import("drizzle-orm");
  const {
    auditLogs,
    checkoutSessions,
    invoices,
    ledgerTransactions,
    merchants,
    paymentLinks,
    products,
    storedObjects,
    transfers,
    userProfiles,
    users,
    walletHolds,
    wallets,
  } = dbModule;
  const db = dbModule.db;

  const merchantRows = await db
    .select({ id: merchants.id })
    .from(merchants)
    .where(inArray(merchants.ownerUserId, TEST_USERS));
  const merchantIds = merchantRows.map((row) => row.id);
  const invoiceRows =
    merchantIds.length > 0
      ? await db
          .select({ id: invoices.id })
          .from(invoices)
          .where(inArray(invoices.merchantId, merchantIds))
      : [];
  const invoiceIds = invoiceRows.map((row) => row.id);

  await db.delete(storedObjects).where(inArray(storedObjects.ownerId, TEST_USERS));
  if (createdWalletIds.length > 0) {
    await db.delete(walletHolds).where(inArray(walletHolds.walletId, createdWalletIds));
  }
  // Ledger rows (entries cascade from transactions) before wallets, keyed
  // by this suite's unique RUN and by invoice/merchant references.
  await db
    .delete(ledgerTransactions)
    .where(sql`${ledgerTransactions.idempotencyKey} like ${`%${RUN}%`}`);
  const referenceIds = [...invoiceIds, ...merchantIds];
  if (referenceIds.length > 0) {
    await db
      .delete(ledgerTransactions)
      .where(inArray(ledgerTransactions.referenceId, referenceIds));
  }
  await db
    .delete(transfers)
    .where(
      or(
        inArray(transfers.senderUserId, TEST_USERS),
        inArray(transfers.recipientUserId, TEST_USERS),
      ),
    );
  if (merchantIds.length > 0) {
    await db.delete(checkoutSessions).where(inArray(checkoutSessions.merchantId, merchantIds));
    await db.delete(paymentLinks).where(inArray(paymentLinks.merchantId, merchantIds));
    await db.delete(invoices).where(inArray(invoices.merchantId, merchantIds));
    await db.delete(products).where(inArray(products.merchantId, merchantIds));
    await db.delete(merchants).where(inArray(merchants.id, merchantIds));
  }
  await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, TEST_USERS));
  if (createdWalletIds.length > 0) {
    await db.delete(wallets).where(inArray(wallets.id, createdWalletIds));
  }
  await db.delete(userProfiles).where(inArray(userProfiles.userId, TEST_USERS));
  await db.delete(users).where(inArray(users.id, TEST_USERS));
  void eq;
});

async function balanceOf(walletId: string): Promise<number> {
  return (await harness!.ledger.getBalance(walletId)).availableMinor;
}

describe("merchant DB flows (local dev database)", () => {
  it("onboards a merchant with default fee schedule and a slug guard", async () => {
    if (!harness) return;
    const { service } = harness;
    expect(await service.getMyMerchant({ userId: OWNER })).toBeNull();

    const slug = `merchant-${RUN}`;
    const merchant = await service.createMerchant(
      { userId: OWNER },
      { businessName: "Test Merchant", slug, email: `${OWNER}@trustpay.test`, currency: "USD" },
    );
    merchantId = merchant.id;
    expect(merchant.status).toBe("active");
    expect(merchant.feeBps).toBe(290);
    expect(merchant.feeFixedMinor).toBe(30);
    expect(merchant.payoutWalletId).toBe(harness.ownerUsd);
    expect(merchant.logoStorageKey).toBeNull();

    await expect(
      service.createMerchant(
        { userId: OWNER },
        {
          businessName: "Again",
          slug: `again-${RUN}`,
          email: `${OWNER}@trustpay.test`,
          currency: "USD",
        },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_CONFLICT" });

    await expect(
      service.createMerchant(
        { userId: OTHER },
        { businessName: "Copycat", slug, email: `${OTHER}@trustpay.test`, currency: "USD" },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_SLUG_TAKEN" });
  });

  it("creates a product, mints its payment link, and guards SKU uniqueness", async () => {
    if (!harness || !dbModule) return;
    const { service } = harness;
    const sku = `NIMBUS-${RUN}`;
    const product = await service.createProduct(
      { userId: OWNER },
      { name: "Nimbus", description: "Demo product", sku, currency: "USD", priceMinor: 4900 },
    );
    productId = product.id;
    expect(product.status).toBe("active");
    expect(product.paymentLinkSlug).toBe(`product-${product.id}`);
    expect(product.paymentLinkId).toBeTruthy();

    const { eq } = await import("drizzle-orm");
    const [link] = await dbModule.db
      .select()
      .from(dbModule.paymentLinks)
      .where(eq(dbModule.paymentLinks.slug, `product-${product.id}`))
      .limit(1);
    expect(link?.amountMinor).toBe(4900);
    expect(link?.status).toBe("active");
    expect(link?.merchantId).toBe(merchantId);

    await expect(
      service.createProduct(
        { userId: OWNER },
        { name: "Nimbus again", sku, currency: "USD", priceMinor: 100 },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_SKU_TAKEN" });

    const listed = await service.listProducts({ userId: OWNER }, { limit: 10 });
    expect(listed.items.some((item) => item.id === product.id)).toBe(true);
  });

  it("creates, issues, and pays an invoice settling net of the snapshotted fee", async () => {
    if (!harness || !dbModule) return;
    const { service } = harness;

    // Tie a real checkout-session row (read-only from this slice's view).
    const [session] = await dbModule.db
      .insert(dbModule.checkoutSessions)
      .values({
        merchantId,
        payerUserId: PAYER,
        currency: "USD",
        amountMinor: 4900,
        feeMinor: 173,
        netMinor: 4727,
        status: "paid",
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        meta: { test: RUN },
      })
      .returning({ id: dbModule.checkoutSessions.id });

    const invoice = await service.createInvoice(
      { userId: OWNER },
      {
        payerUserId: PAYER,
        productId,
        checkoutSessionId: session!.id,
        currency: "USD",
        amountMinor: 4900,
        idempotencyKey: `test-merchant-invoice-${RUN}`,
        meta: { channel: "test" },
      },
    );
    invoice1Id = invoice.id;
    expect(invoice.number).toBe("INV-000001");
    expect(invoice.status).toBe("draft");
    expect(invoice.feeMinor).toBe(173);
    expect(invoice.netMinor).toBe(4727);
    const meta = invoice.meta as {
      productSnapshot?: { priceMinor?: number };
      checkoutSessionId?: string;
    };
    expect(meta.productSnapshot?.priceMinor).toBe(4900);
    expect(meta.checkoutSessionId).toBe(session!.id);

    // Idempotent replay returns the same invoice; changed details conflict.
    const replay = await service.createInvoice(
      { userId: OWNER },
      {
        payerUserId: PAYER,
        currency: "USD",
        amountMinor: 4900,
        idempotencyKey: `test-merchant-invoice-${RUN}`,
      },
    );
    expect(replay.id).toBe(invoice.id);
    await expect(
      service.createInvoice(
        { userId: OWNER },
        {
          payerUserId: PAYER,
          currency: "USD",
          amountMinor: 9999,
          idempotencyKey: `test-merchant-invoice-${RUN}`,
        },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_IDEMPOTENCY_CONFLICT" });

    // Line items must sum to the invoice amount; unknown sessions rejected.
    await expect(
      service.createInvoice(
        { userId: OWNER },
        {
          payerUserId: PAYER,
          currency: "USD",
          amountMinor: 4900,
          lineItems: [{ name: "x", quantity: 1, unitPriceMinor: 100 }],
        },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_INVALID_INPUT" });
    await expect(
      service.createInvoice(
        { userId: OWNER },
        {
          payerUserId: PAYER,
          currency: "USD",
          amountMinor: 4900,
          checkoutSessionId: "00000000-0000-0000-0000-000000000001",
        },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_CHECKOUT_SESSION_NOT_FOUND" });

    // Draft invoices are not payable yet.
    await expect(
      service.payInvoice(
        { userId: PAYER },
        { invoiceId: invoice.id, idempotencyKey: `test-merchant-paydraft-${RUN}` },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_INVOICE_NOT_PAYABLE" });

    const issued = await service.issueInvoice({ userId: OWNER }, { invoiceId: invoice.id });
    expect(issued.status).toBe("issued");

    // Price edits and fee-schedule edits must not rewrite the snapshot.
    await service.updateProduct({ userId: OWNER }, { productId, priceMinor: 5900 });
    const { eq } = await import("drizzle-orm");
    const [link] = await dbModule.db
      .select()
      .from(dbModule.paymentLinks)
      .where(eq(dbModule.paymentLinks.slug, `product-${productId}`))
      .limit(1);
    expect(link?.amountMinor).toBe(5900);
    await service.updateMerchant({ userId: OWNER }, { feeBps: 100, feeFixedMinor: 10 });
    const reread = await service.getInvoice({ userId: OWNER }, { invoiceId: invoice.id });
    expect(reread.amountMinor).toBe(4900);
    expect(reread.feeMinor).toBe(173);
    expect(reread.netMinor).toBe(4727);

    // Only the designated payer can pay; the merchant cannot pay themselves.
    await expect(
      service.payInvoice(
        { userId: OTHER },
        { invoiceId: invoice.id, idempotencyKey: `test-merchant-payother-${RUN}` },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_FORBIDDEN" });
    await expect(
      service.payInvoice(
        { userId: OWNER },
        { invoiceId: invoice.id, idempotencyKey: `test-merchant-payown-${RUN}` },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_SELF_PAYMENT" });

    const paid = await service.payInvoice(
      { userId: PAYER },
      { invoiceId: invoice.id, idempotencyKey: `test-merchant-pay1-${RUN}` },
    );
    invoice1TransferId = paid.transferId ?? "";
    expect(paid.invoice.status).toBe("paid");
    expect(paid.transferId).toBeTruthy();
    expect(await balanceOf(harness.payerUsd)).toBe(195_100);
    expect(await balanceOf(harness.ownerUsd)).toBe(4727);
    expect(await balanceOf(harness.feeUsd)).toBe(173);

    const replayed = await service.payInvoice(
      { userId: PAYER },
      { invoiceId: invoice.id, idempotencyKey: `test-merchant-pay1-${RUN}` },
    );
    expect(replayed.transferId).toBe(invoice1TransferId);
    expect(await balanceOf(harness.payerUsd)).toBe(195_100);
    await expect(
      service.payInvoice(
        { userId: PAYER },
        { invoiceId: invoice.id, idempotencyKey: `test-merchant-pay1b-${RUN}` },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_INVOICE_ALREADY_PAID" });
  });

  it("honours the new fee schedule on later invoices and stops risk-blocked payments", async () => {
    if (!harness) return;
    const { service } = harness;
    const invoice = await service.createInvoice(
      { userId: OWNER },
      { payerUserId: PAYER, currency: "USD", amountMinor: 10_000 },
    );
    expect(invoice.feeMinor).toBe(110); // 100 bps of 10000 = 100, + 10 fixed
    expect(invoice.netMinor).toBe(9890);
    await service.issueInvoice({ userId: OWNER }, { invoiceId: invoice.id });

    riskState.decision = "block";
    await expect(
      service.payInvoice(
        { userId: PAYER },
        { invoiceId: invoice.id, idempotencyKey: `test-merchant-payblock-${RUN}` },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_RISK_BLOCKED" });
    riskState.decision = "allow";
    expect(await balanceOf(harness.payerUsd)).toBe(195_100);
    const stillIssued = await service.getInvoice({ userId: OWNER }, { invoiceId: invoice.id });
    expect(stillIssued.status).toBe("issued");

    const paid = await service.payInvoice(
      { userId: PAYER },
      { invoiceId: invoice.id, idempotencyKey: `test-merchant-pay2-${RUN}` },
    );
    expect(paid.invoice.status).toBe("paid");
    expect(await balanceOf(harness.ownerUsd)).toBe(4727 + 9890);
    expect(await balanceOf(harness.feeUsd)).toBe(173 + 110);
  });

  it("pays out only up to the net available balance, above the threshold", async () => {
    if (!harness) return;
    const { service } = harness;
    const available = await balanceOf(harness.ownerUsd);
    expect(available).toBe(14_617);

    await expect(
      service.requestPayout(
        { userId: OWNER },
        { amountMinor: 50, currency: "USD", idempotencyKey: `test-merchant-payouttiny-${RUN}` },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_BELOW_PAYOUT_THRESHOLD" });
    await expect(
      service.requestPayout(
        { userId: OWNER },
        {
          amountMinor: available + 1,
          currency: "USD",
          idempotencyKey: `test-merchant-payoutover-${RUN}`,
        },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_INSUFFICIENT_FUNDS" });

    const clearingBefore = await balanceOf(harness.clearingUsd);
    const payout = await service.requestPayout(
      { userId: OWNER },
      { amountMinor: available, currency: "USD", idempotencyKey: `test-merchant-payout1-${RUN}` },
    );
    expect(payout.status).toBe("completed");
    expect(payout.feeMinor).toBe(0);
    expect(payout.netMinor).toBe(available);
    expect(await balanceOf(harness.ownerUsd)).toBe(0);
    expect(await balanceOf(harness.clearingUsd)).toBe(clearingBefore + available);

    const replayed = await service.requestPayout(
      { userId: OWNER },
      { amountMinor: available, currency: "USD", idempotencyKey: `test-merchant-payout1-${RUN}` },
    );
    expect(replayed.id).toBe(payout.id);
    expect(await balanceOf(harness.clearingUsd)).toBe(clearingBefore + available);

    const history = await service.listPayouts({ userId: OWNER }, { limit: 10 });
    expect(history.items[0]?.id).toBe(payout.id);
    expect(publishedEvents.some((event) => event.type === "payout.completed")).toBe(true);
  });

  it("reads payouts net of refunds (refund debits shrink the payable balance)", async () => {
    if (!harness) return;
    const { service, ledger } = harness;
    const invoice = await service.createInvoice(
      { userId: OWNER },
      { payerUserId: PAYER, currency: "USD", amountMinor: 10_000 },
    );
    await service.issueInvoice({ userId: OWNER }, { invoiceId: invoice.id });
    await service.payInvoice(
      { userId: PAYER },
      { invoiceId: invoice.id, idempotencyKey: `test-merchant-pay3-${RUN}` },
    );
    expect(await balanceOf(harness.ownerUsd)).toBe(9890);

    // Simulate an A07 refund debiting the merchant wallet.
    await ledger.postTransaction({
      kind: "refund",
      currency: "USD",
      idempotencyKey: `test-merchant-refund-${RUN}`,
      actorUserId: OWNER,
      referenceType: "refund",
      referenceId: invoice.id,
      entries: [
        { walletId: harness.ownerUsd, amountMinor: -2000, currency: "USD" },
        { walletId: harness.payerUsd, amountMinor: 2000, currency: "USD" },
      ],
    });
    expect(await balanceOf(harness.ownerUsd)).toBe(7890);
    await expect(
      service.requestPayout(
        { userId: OWNER },
        { amountMinor: 9890, currency: "USD", idempotencyKey: `test-merchant-payoutnet-${RUN}` },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_INSUFFICIENT_FUNDS" });
    const payout = await service.requestPayout(
      { userId: OWNER },
      { amountMinor: 7890, currency: "USD", idempotencyKey: `test-merchant-payoutnet2-${RUN}` },
    );
    expect(payout.netMinor).toBe(7890);
    expect(await balanceOf(harness.ownerUsd)).toBe(0);
  });

  it("derives logo and product image keys from owned storage objects", async () => {
    if (!harness || !dbModule) return;
    const { service } = harness;
    const logoKey = `merchant-logos/${OWNER}/logo.png`;
    const imageKey = `product-images/${OWNER}/${productId}/nimbus.png`;
    for (const storageKey of [logoKey, imageKey]) {
      await dbModule.db.insert(dbModule.storedObjects).values({
        ownerId: OWNER,
        storageKey,
        status: "ready",
        mimeType: "image/png",
        byteSize: 128,
        originalName: storageKey.split("/").at(-1)!,
      });
    }
    const updated = await service.updateMerchant({ userId: OWNER }, { logoStorageKey: logoKey });
    expect(updated.logoStorageKey).toBe(logoKey);
    await expect(
      service.updateMerchant(
        { userId: OWNER },
        { logoStorageKey: `merchant-logos/${OTHER}/x.png` },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_INVALID_INPUT" });

    const product = await service.updateProduct(
      { userId: OWNER },
      { productId, imageStorageKey: imageKey },
    );
    expect(product.imageStorageKey).toBe(imageKey);
  });

  it("enforces object-level access and holds funds on a risk hold", async () => {
    if (!harness || !dbModule) return;
    const { service, ledger } = harness;
    await expect(
      service.getInvoice({ userId: OTHER }, { invoiceId: invoice1Id }),
    ).rejects.toMatchObject({
      code: "MERCHANT_FORBIDDEN",
    });
    await expect(service.listProducts({ userId: OTHER }, {})).rejects.toMatchObject({
      code: "MERCHANT_NOT_FOUND",
    });
    expect(await service.getMyMerchant({ userId: OTHER })).toBeNull();
    await expect(
      service.issueInvoice({ userId: PAYER }, { invoiceId: invoice1Id }),
    ).rejects.toMatchObject({ code: "MERCHANT_FORBIDDEN" });

    const invoice = await service.createInvoice(
      { userId: OWNER },
      { payerUserId: PAYER, currency: "USD", amountMinor: 5000 },
    );
    await service.issueInvoice({ userId: OWNER }, { invoiceId: invoice.id });
    riskState.decision = "hold";
    await expect(
      service.payInvoice(
        { userId: PAYER },
        { invoiceId: invoice.id, idempotencyKey: `test-merchant-payhold-${RUN}` },
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_RISK_HOLD" });
    riskState.decision = "allow";
    const payerBalance = await ledger.getBalance(harness.payerUsd);
    expect(payerBalance.heldMinor).toBeGreaterThanOrEqual(5000);
    const reread = await service.getInvoice({ userId: OWNER }, { invoiceId: invoice.id });
    expect(reread.status).toBe("issued");

    const { eq } = await import("drizzle-orm");
    const [hold] = await dbModule.db
      .select({ id: dbModule.walletHolds.id })
      .from(dbModule.walletHolds)
      .where(eq(dbModule.walletHolds.idempotencyKey, `invoice-payment-hold:${invoice.id}`))
      .limit(1);
    expect(hold).toBeTruthy();
    await ledger.releaseHold(hold!.id, PAYER);
  });

  it("deactivates a product and its payment link together", async () => {
    if (!harness || !dbModule) return;
    const { service } = harness;
    const deactivated = await service.deactivateProduct({ userId: OWNER }, { productId });
    expect(deactivated.status).toBe("inactive");
    const { eq } = await import("drizzle-orm");
    const [link] = await dbModule.db
      .select()
      .from(dbModule.paymentLinks)
      .where(eq(dbModule.paymentLinks.slug, `product-${productId}`))
      .limit(1);
    expect(link?.status).toBe("inactive");
  });

  it("leaves its own wallets reconciled on the shared USD ledger", async () => {
    if (!harness) return;
    // NOTE (shared DB): the seeded clearing USD wallet already carries a
    // pre-existing discrepancy (delta -7500, balance-after chain breaks at
    // the `seed:disputes:topup:buyer:USD` entry) that predates this suite
    // and is unrelated to merchant postings, which all flow through the
    // ledger service onto throwaway wallets. Assert this suite's wallets
    // reconcile exactly; the seed discrepancy is flagged for the integrator.
    const result = await harness.ledger.reconcile("USD");
    const own = result.discrepancies.filter((d) => createdWalletIds.includes(d.walletId));
    expect(own).toEqual([]);
  });
});
