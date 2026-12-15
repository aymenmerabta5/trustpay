// Integration: QR validation inside the real customer payment flow.
//
// Two DB-gated paths (self-skip without a local database, same pattern as
// checkout.test.ts / fraud-service.test.ts):
//   - scorePayment with a qrPayload: the validator runs before the model and a
//     hard reject blocks the payment;
//   - checkout session creation with a qrPayload: the expected amount comes
//     from the server-side payment link, unknown merchants / amount / currency
//     mismatches are rejected, and the displayed merchant name comes from the
//     registry, never from the payload.
//
// Run for real with:
//   bun --env-file=.env.local --conditions=react-server test \
//     packages/services/tests/qr-checkout-integration.test.ts

import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { crc16CcittFalse } from "../src/risk/qr/qr-integrity";

type DbModule = typeof import("@repo/database");
type CheckoutModule = typeof import("../src/checkout/service");
type CheckoutAdaptersModule = typeof import("../src/checkout/adapters");
type FraudModule = typeof import("../src/risk/fraud-service");

let dbModule: DbModule | null = null;
let checkoutModule: CheckoutModule | null = null;
let checkoutAdapters: CheckoutAdaptersModule | null = null;
let fraudModule: FraudModule | null = null;

const RUN = `qr-it-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
const PAYER = `${RUN}-payer`;
const MERCHANT_OWNER = `${RUN}-merchant-owner`;
const TEST_USERS = [PAYER, MERCHANT_OWNER];

beforeAll(async () => {
  // Plain `bun test` has no database environment: skip without importing the
  // database package (which would log an env-validation error).
  if (!process.env.POSTGRES_PASSWORD) return;
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    checkoutModule = (await import("../src/checkout/service")) as CheckoutModule;
    checkoutAdapters = (await import("../src/checkout/adapters")) as CheckoutAdaptersModule;
    fraudModule = (await import("../src/risk/fraud-service")) as FraudModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);
  } catch {
    dbModule = null;
    checkoutModule = null;
    checkoutAdapters = null;
    fraudModule = null;
  }
});

afterAll(async () => {
  if (!dbModule) return;
  const { eq, inArray, like, sql } = await import("drizzle-orm");
  const db = dbModule.db;
  const queueRows = await db
    .select({ id: dbModule.analystQueue.id })
    .from(dbModule.analystQueue)
    .where(sql`${dbModule.analystQueue.txnId} like ${`${RUN}%`}`);
  const queueIds = queueRows.map((row) => row.id);
  if (queueIds.length > 0) {
    await db
      .delete(dbModule.analystDecisions)
      .where(inArray(dbModule.analystDecisions.queueId, queueIds));
    await db.delete(dbModule.analystQueue).where(inArray(dbModule.analystQueue.id, queueIds));
  }
  await db
    .delete(dbModule.fraudAssessments)
    .where(like(dbModule.fraudAssessments.subjectId, `${RUN}%`));

  const merchantRows = await db
    .select({ id: dbModule.merchants.id })
    .from(dbModule.merchants)
    .where(eq(dbModule.merchants.ownerUserId, MERCHANT_OWNER));
  const merchantIds = merchantRows.map((row) => row.id);
  if (merchantIds.length > 0) {
    await db
      .delete(dbModule.checkoutSessions)
      .where(inArray(dbModule.checkoutSessions.merchantId, merchantIds));
    await db
      .delete(dbModule.paymentLinks)
      .where(inArray(dbModule.paymentLinks.merchantId, merchantIds));
    await db.delete(dbModule.merchants).where(inArray(dbModule.merchants.id, merchantIds));
  }
  await db.delete(dbModule.users).where(inArray(dbModule.users.id, TEST_USERS));
});

// ---------------------------------------------------------------------------
// EMVCo payload builder
// ---------------------------------------------------------------------------

function tlv(tag: string, value: string): string {
  return `${tag}${String([...value].length).padStart(2, "0")}${value}`;
}

function buildQr(input: {
  merchantId: string;
  merchantName: string;
  amountDzd: number;
  currency?: string;
}): string {
  const template = [tlv("00", "dz.com.trustpay"), tlv("01", input.merchantId)].join("");
  const fields = [
    tlv("00", "01"),
    tlv("01", "12"),
    tlv("26", template),
    tlv("52", "5411"),
    tlv("53", input.currency ?? "012"),
    tlv("54", input.amountDzd.toFixed(2)),
    tlv("58", "DZ"),
    tlv("59", input.merchantName),
    tlv("60", "Alger"),
  ].join("");
  const signed = `${fields}6304`;
  return `${signed}${crc16CcittFalse(signed)}`;
}

const basePayment = {
  channel: "mobile" as const,
  merchantWilaya: "Alger",
  payerHomeWilaya: "Alger",
  ipWilaya: "Alger",
  deviceOs: "android",
  deviceAgeDays: 400,
  failedPins1h: 0,
  eventTime: "2026-08-15T12:00:00+01:00",
};

async function seedMerchant(): Promise<{ id: string; slug: string; name: string }> {
  const db = dbModule!.db;
  const { eq } = await import("drizzle-orm");
  const slug = `qr-merchant-${RUN}`;
  const name = "QR Integration Merchant";
  await db
    .insert(dbModule!.users)
    .values([
      { id: PAYER, name: "QR payer", email: `${PAYER}@trustpay.test`, emailVerified: true },
      {
        id: MERCHANT_OWNER,
        name: "QR merchant",
        email: `${MERCHANT_OWNER}@trustpay.test`,
        emailVerified: true,
      },
    ])
    .onConflictDoNothing();
  const inserted = await db
    .insert(dbModule!.merchants)
    .values({
      ownerUserId: MERCHANT_OWNER,
      businessName: name,
      slug,
      email: `${MERCHANT_OWNER}@trustpay.test`,
      currency: "DZD",
      status: "active",
      feeBps: 290,
      feeFixedMinor: 30,
    })
    .onConflictDoNothing()
    .returning({ id: dbModule!.merchants.id });
  const id =
    inserted[0]?.id ??
    (
      await db
        .select({ id: dbModule!.merchants.id })
        .from(dbModule!.merchants)
        .where(eq(dbModule!.merchants.ownerUserId, MERCHANT_OWNER))
        .limit(1)
    )[0]?.id;
  return { id: id!, slug, name };
}

// ---------------------------------------------------------------------------
// scorePayment with a QR payload
// ---------------------------------------------------------------------------

describe("scorePayment QR integration (local dev database)", () => {
  it("verifies a registry-backed payload and blocks a tampered one", async () => {
    if (!dbModule || !fraudModule) return; // self-skip
    const merchant = await seedMerchant();
    const fraud = fraudModule.createFraudService({ database: dbModule.db });
    const actor = { userId: PAYER, role: "user" as const };

    const valid = buildQr({
      merchantId: merchant.slug,
      merchantName: merchant.name,
      amountDzd: 2500,
    });
    const scored = await fraud.scorePayment(actor, {
      ...basePayment,
      amountDzd: 2500,
      subjectId: `${RUN}-scored`,
      qrPayload: valid,
      qrSource: "camera",
    });
    expect(scored.qrVerification).not.toBeNull();
    expect(scored.qrVerification?.hardRejects).toEqual([]);
    expect(scored.qrVerification?.merchantName).toBe(merchant.name);

    // Same payload with the amount edited but the old CRC: the integrity
    // control is what blocks it, before any model reason.
    const tampered = valid.replace("2500.00", "1500.00");
    const blocked = await fraud.scorePayment(actor, {
      ...basePayment,
      amountDzd: 2500,
      subjectId: `${RUN}-tampered`,
      qrPayload: tampered,
    });
    expect(blocked.decision).toBe("block");
    expect(blocked.qrVerification?.hardRejects).toContain("crc_invalid");

    // Unknown merchant: the registry check, not the CRC, is the control.
    const unknown = buildQr({
      merchantId: `M-UNKNOWN-${RUN}`,
      merchantName: merchant.name,
      amountDzd: 2500,
    });
    const unknownResult = await fraud.scorePayment(actor, {
      ...basePayment,
      amountDzd: 2500,
      subjectId: `${RUN}-unknown`,
      qrPayload: unknown,
    });
    expect(unknownResult.decision).toBe("block");
    expect(unknownResult.qrVerification?.hardRejects).toContain("unknown_merchant");
  });
});

// ---------------------------------------------------------------------------
// Checkout with QR validation
// ---------------------------------------------------------------------------

describe("checkout QR integration (local dev database)", () => {
  it("binds the server-side link amount, registry merchant and currency", async () => {
    if (!dbModule || !checkoutModule) return; // self-skip
    const merchant = await seedMerchant();
    const riskCalls: unknown[] = [];
    const service = checkoutModule.createCheckoutService({
      database: dbModule.db,
      ledger: {} as never,
      risk: {
        evaluate: async (request: unknown) => {
          riskCalls.push(request);
          return { decision: "allow" as const, score: 0, ruleHits: [] };
        },
      },
      audit: { record: async () => ({ id: `${RUN}-audit` }) },
      directory: checkoutAdapters!.createDrizzleCheckoutDirectory(dbModule.db),
      notifier: { publishToUser: async () => undefined },
      events: { publishPaymentEvent: async () => undefined },
    });
    const merchantActor = { userId: MERCHANT_OWNER };
    const payerActor = { userId: PAYER };

    const link = await service.createPaymentLink(merchantActor, {
      title: "QR integration link",
      amountMinor: 5000,
      currency: "DZD",
      slug: `qr-link-${RUN}`,
    });

    const valid = buildQr({
      merchantId: merchant.slug,
      merchantName: merchant.name,
      amountDzd: 50,
    });
    const verified = await service.createCheckoutSession(payerActor, {
      paymentLinkId: link.slug,
      currency: "DZD",
      qrPayload: valid,
    });
    expect(verified.qrVerification?.merchantName).toBe(merchant.name);
    expect(verified.qrVerification?.boundAmountDzd).toBe(50);
    expect(verified.qrVerification?.hardRejects).toEqual([]);

    // Read-only verification surfaces the same registry name to the pay screen.
    const preview = await service.verifyCheckoutQr(null, {
      paymentLinkId: link.slug,
      qrPayload: valid,
    });
    expect(preview.ok).toBe(true);
    expect(preview.merchantName).toBe(merchant.name);
    expect(preview.amountMinor).toBe(5000);

    // Amount tampering: the payload binds 49.00 DZD, the link expects 50.00.
    const wrongAmount = buildQr({
      merchantId: merchant.slug,
      merchantName: merchant.name,
      amountDzd: 49,
    });
    await expect(
      service.createCheckoutSession(payerActor, {
        paymentLinkId: link.slug,
        currency: "DZD",
        qrPayload: wrongAmount,
      }),
    ).rejects.toMatchObject({
      code: "CHECKOUT_QR_INVALID",
      meta: { hardRejects: expect.arrayContaining(["amount_mismatch"]) },
    });

    // Pay re-validates before the wallet or risk port is reached: a bad payload
    // on an existing session fails as a QR error, not as a missing wallet.
    await expect(
      service.payCheckoutSession(payerActor, {
        sessionId: verified.id,
        idempotencyKey: `${RUN}-pay-bad-qr`,
        qrPayload: wrongAmount,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_QR_INVALID" });

    // Sticker swap: printed name differs -> explicit confirmation required.
    const swappedName = buildQr({
      merchantId: merchant.slug,
      merchantName: "Evil Shop",
      amountDzd: 50,
    });
    await expect(
      service.createCheckoutSession(payerActor, {
        paymentLinkId: link.slug,
        currency: "DZD",
        qrPayload: swappedName,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_QR_CONFIRMATION_REQUIRED" });
    const confirmed = await service.createCheckoutSession(payerActor, {
      paymentLinkId: link.slug,
      currency: "DZD",
      qrPayload: swappedName,
      merchantNameConfirmed: true,
    });
    expect(confirmed.qrVerification?.warnings).toContain("merchant_name_mismatch");

    // Unknown merchant is a hard merchant reject.
    const unknown = buildQr({
      merchantId: `M-UNKNOWN-${RUN}`,
      merchantName: merchant.name,
      amountDzd: 50,
    });
    await expect(
      service.createCheckoutSession(payerActor, {
        paymentLinkId: link.slug,
        currency: "DZD",
        qrPayload: unknown,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_QR_MERCHANT_MISMATCH" });

    // Non-DZD checkout: the QR is refused explicitly, never read as DZD.
    const usdLink = await service.createPaymentLink(merchantActor, {
      title: "USD QR integration link",
      amountMinor: 5000,
      currency: "USD",
      slug: `qr-usd-link-${RUN}`,
    });
    await expect(
      service.createCheckoutSession(payerActor, {
        paymentLinkId: usdLink.slug,
        currency: "USD",
        qrPayload: valid,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_QR_UNSUPPORTED_CURRENCY" });

    // The rejected payloads never reached risk scoring.
    expect(riskCalls).toEqual([]);
  });
});
