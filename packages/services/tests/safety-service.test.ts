import { afterAll, beforeAll, describe, expect, it } from "bun:test";

// DB-gated integration coverage for the safety service. It self-skips without
// a reachable local database (same convention as disputes.test.ts):
//   bun --env-file=.env.local --conditions=react-server test packages/services/tests/safety-service.test.ts

type DbModule = typeof import("@repo/database");
type SafetyModule = typeof import("../src/safety/service");

let dbModule: DbModule | null = null;
let safetyModule: SafetyModule | null = null;

const RUN = `t${Date.now()}`;
const PAYER = `test_safety_payer_${RUN}`;
const MERCHANT_OWNER = `test_safety_merchant_${RUN}`;
const STRANGER = `test_safety_stranger_${RUN}`;

let merchantId = "";
let invoiceNumber = "";
let assessmentId = "";
let queueTxnId = "";
let schemaReady = true;

const PEPPER = "test-pepper-0123456789";

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    safetyModule = (await import("../src/safety/service")) as SafetyModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);
    // The shared checkout can have unapplied migrations from other agents;
    // skip only the assessment-dependent test when the column is absent.
    const ready = (await dbModule.db.execute(
      sql`select 1 from information_schema.columns where table_name = 'fraud_assessments' and column_name = 'threshold_version' limit 1`,
    )) as unknown as { rows?: unknown[] };
    schemaReady = (ready.rows?.length ?? 0) > 0;
  } catch {
    dbModule = null;
    safetyModule = null;
  }
});

afterAll(async () => {
  if (!dbModule) return;
  const { inArray, or, eq } = await import("drizzle-orm");
  const {
    analystQueue,
    auditLogs,
    contacts,
    fraudAssessments,
    invoices,
    merchants,
    transfers,
    users,
  } = dbModule;
  const testUsers = [PAYER, MERCHANT_OWNER, STRANGER];
  if (queueTxnId) {
    await dbModule.db.delete(analystQueue).where(eq(analystQueue.txnId, queueTxnId));
  }
  if (assessmentId) {
    await dbModule.db.delete(fraudAssessments).where(eq(fraudAssessments.id, assessmentId));
  }
  await dbModule.db.delete(invoices).where(inArray(invoices.payerUserId, testUsers));
  await dbModule.db.delete(transfers).where(inArray(transfers.senderUserId, testUsers));
  await dbModule.db.delete(contacts).where(inArray(contacts.userId, testUsers));
  await dbModule.db.delete(merchants).where(inArray(merchants.ownerUserId, testUsers));
  await dbModule.db.delete(auditLogs).where(inArray(auditLogs.actorUserId, testUsers));
  await dbModule.db.delete(users).where(or(inArray(users.id, testUsers)));
});

describe("safety service (database)", () => {
  it("seeds throwaway users, merchant, transfer and invoice", async () => {
    if (!dbModule) return;
    const { merchants, transfers, invoices, users } = dbModule;
    await dbModule.db.insert(users).values([
      { id: PAYER, name: "Safety Payer", email: `${PAYER}@example.test` },
      { id: MERCHANT_OWNER, name: "Safety Merchant", email: `${MERCHANT_OWNER}@example.test` },
      { id: STRANGER, name: "Safety Stranger", email: `${STRANGER}@example.test` },
    ]);
    const [merchant] = await dbModule.db
      .insert(merchants)
      .values({
        ownerUserId: MERCHANT_OWNER,
        businessName: "Café El Djazair",
        slug: `safety-${RUN}`,
        email: `merchant-${RUN}@example.test`,
        currency: "DZD",
      })
      .returning({ id: merchants.id });
    merchantId = merchant!.id;
    await dbModule.db.insert(transfers).values({
      senderUserId: PAYER,
      recipientUserId: MERCHANT_OWNER,
      currency: "DZD",
      amountMinor: 250_00,
      feeMinor: 0,
      netMinor: 250_00,
      status: "completed",
      idempotencyKey: `safety-test-${RUN}`,
    });
    invoiceNumber = `INV-${RUN.toUpperCase()}`;
    await dbModule.db.insert(invoices).values({
      merchantId,
      payerUserId: PAYER,
      number: invoiceNumber,
      currency: "DZD",
      amountMinor: 250_00,
      feeMinor: 0,
      netMinor: 250_00,
      status: "paid",
      paidAt: new Date(),
    });
  });

  it("counts today's spend and blocks a payment above the remaining limit", async () => {
    if (!dbModule || !safetyModule) return;
    const service = safetyModule.createSafetyService({ pepper: PEPPER, env: {} });
    const actor = { userId: PAYER, role: "user" };
    const status = await service.dailyLimitStatus(actor);
    expect(status.spentMinor).toBeGreaterThanOrEqual(250_00);
    expect(status.remainingMinor).toBe(status.limitMinor - status.spentMinor);

    await expect(
      service.assertPaymentAllowed(actor, { amountMinor: status.remainingMinor, currency: "DZD" }),
    ).resolves.toMatchObject({ currency: "DZD" });

    try {
      await service.assertPaymentAllowed(actor, {
        amountMinor: status.remainingMinor + 1,
        currency: "DZD",
      });
      throw new Error("should have thrown");
    } catch (error) {
      expect(safetyModule).not.toBeNull();
      const typed = error as { code?: string; meta?: Record<string, unknown> };
      expect(typed.code).toBe("SAFETY_DAILY_LIMIT_EXCEEDED");
      expect(typed.meta).toMatchObject({ remainingMinor: status.remainingMinor });
    }
  });

  it("manages trusted merchants on the existing contacts storage", async () => {
    if (!dbModule || !safetyModule) return;
    const service = safetyModule.createSafetyService({ pepper: PEPPER, env: {} });
    const actor = { userId: PAYER, role: "user" };
    await service.setMerchantTrusted(actor, { merchantId, trusted: true });
    const trusted = await service.listTrustedMerchants(actor);
    expect(trusted.map((item) => item.merchantId)).toContain(merchantId);
    expect((await service.getOverview(actor)).trustedMerchantCount).toBe(1);

    await service.setMerchantTrusted(actor, { merchantId, trusted: false });
    expect(
      (await service.listTrustedMerchants(actor)).map((item) => item.merchantId),
    ).not.toContain(merchantId);
  });

  it("verifies a receipt for its payer and refuses another user", async () => {
    if (!dbModule || !safetyModule) return;
    const service = safetyModule.createSafetyService({ pepper: PEPPER, env: {} });
    const verification = await service.verifyReceipt(
      { userId: PAYER, role: "user" },
      { reference: invoiceNumber },
    );
    expect(verification.verified).toBe(true);
    expect(verification.merchantName).toBe("Café El Djazair");
    expect(verification.amountMinor).toBe(250_00);

    try {
      await service.verifyReceipt({ userId: STRANGER, role: "user" }, { reference: invoiceNumber });
      throw new Error("should have thrown");
    } catch (error) {
      expect((error as { code?: string }).code).toBe("SAFETY_FORBIDDEN");
    }
  });

  it("creates a real analyst-queue entry from a customer fraud report", async () => {
    if (!dbModule || !safetyModule) return;
    const service = safetyModule.createSafetyService({ pepper: PEPPER, env: {} });
    const result = await service.reportFraud(
      { userId: PAYER, role: "user" },
      {
        checkoutSessionId: "checkout-test-1",
        merchantId,
        reasonCodes: ["rc_new_device", "RC_QR_TAMPERED", "not a code"],
        details: "Card 4111 1111 1111 1111 was requested on the phone",
      },
    );
    queueTxnId = result.reference;
    const { analystQueue } = dbModule;
    const { eq } = await import("drizzle-orm");
    const [row] = await dbModule.db
      .select()
      .from(analystQueue)
      .where(eq(analystQueue.id, result.queueId))
      .limit(1);
    expect(row?.flaggedBy).toBe("customer");
    expect(row?.status).toBe("pending");
    expect(row?.reasonCodes).toEqual(["RC_NEW_DEVICE", "RC_QR_TAMPERED"]);
    expect(row?.evidenceRefs).toMatchObject({ reporterUserId: PAYER, channel: "customer_report" });
    expect(row?.notes ?? "").not.toContain("4111");

    const mine = await service.listMyFraudReports({ userId: PAYER, role: "user" });
    expect(mine.map((report) => report.reference)).toContain(result.reference);
  });

  it("projects analyst cases without raw device or IP identifiers", async () => {
    if (!dbModule || !safetyModule || !schemaReady) return;
    const { fraudAssessments, analystQueue } = dbModule;
    const { eq } = await import("drizzle-orm");
    const [assessment] = await dbModule.db
      .insert(fraudAssessments)
      .values({
        environment: "sandbox",
        subjectType: "qr_payment",
        actorUserId: PAYER,
        beneficiaryId: MERCHANT_OWNER,
        merchantId,
        deviceId: "device-abcdef123456",
        ipAddress: "192.168.10.25",
        amountMinor: 250_00,
        currency: "DZD",
        decision: "review",
        modelDecision: "review",
        ruleDecision: "allow",
        score: 0.5,
        reviewThreshold: 0.16,
        blockThreshold: 0.24,
        modelName: "catboost",
        modelVersion: "test",
      })
      .returning({ id: fraudAssessments.id });
    assessmentId = assessment!.id;
    const queueId = await serviceQueueId();
    if (queueId) {
      await dbModule.db
        .update(analystQueue)
        .set({ assessmentId })
        .where(eq(analystQueue.id, queueId));
    }

    const service = safetyModule.createSafetyService({ pepper: PEPPER, env: {} });
    const { maskIdentifier } = await import("../src/risk/privacy/retention");
    const page = await service.listAnalystCases({ userId: PAYER, role: "analyst" }, { limit: 100 });
    const item = page.items.find((entry) => entry.txnId === maskIdentifier(queueTxnId));
    expect(item).toBeDefined();
    const serialized = JSON.stringify(item);
    expect(serialized).not.toContain("192.168.10.25");
    expect(serialized).not.toContain("device-abcdef123456");
    expect(serialized).not.toContain(PAYER);
  });

  it("denies queue access to a plain customer and freezes an account", async () => {
    if (!dbModule || !safetyModule) return;
    const service = safetyModule.createSafetyService({ pepper: PEPPER, env: {} });
    try {
      await service.listAnalystCases({ userId: PAYER, role: "user" }, {});
      throw new Error("should have thrown");
    } catch (error) {
      expect((error as { code?: string }).code).toBe("SAFETY_FORBIDDEN");
    }

    const result = await service.freezeAccount(
      { userId: PAYER, role: "user" },
      { reason: "lost phone" },
    );
    expect(result.frozen).toBe(true);
    const { users } = dbModule;
    const { eq } = await import("drizzle-orm");
    const [row] = await dbModule.db
      .select({ banned: users.banned, banReason: users.banReason })
      .from(users)
      .where(eq(users.id, PAYER))
      .limit(1);
    expect(row?.banned).toBe(true);
    expect(row?.banReason).toContain("CUSTOMER_FREEZE");
  });
});

async function serviceQueueId(): Promise<string | null> {
  if (!dbModule || !queueTxnId) return null;
  const { analystQueue } = dbModule;
  const { eq } = await import("drizzle-orm");
  const [row] = await dbModule.db
    .select({ id: analystQueue.id })
    .from(analystQueue)
    .where(eq(analystQueue.txnId, queueTxnId))
    .limit(1);
  return row?.id ?? null;
}
