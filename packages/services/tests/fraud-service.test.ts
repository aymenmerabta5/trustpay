import { afterAll, beforeAll, describe, expect, it } from "bun:test";

// ---------------------------------------------------------------------------
// DB-gated integration for the C1 fraud service (self-skips without a local
// database, same pattern as risk.test.ts). Run for real with:
//   bun --env-file=.env.local --conditions=react-server test \
//     packages/services/tests/fraud-service.test.ts
// ---------------------------------------------------------------------------

type DbModule = typeof import("@repo/database");
type FraudModule = typeof import("../src/risk/fraud-service");

let dbModule: DbModule | null = null;
let fraudModule: FraudModule | null = null;
const runId = `fraud-test-${Date.now()}`;
const createdUserIds: string[] = [];
const createdMerchantIds: string[] = [];

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    fraudModule = (await import("../src/risk/fraud-service")) as FraudModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);
  } catch {
    dbModule = null;
    fraudModule = null;
  }
});

afterAll(async () => {
  if (!dbModule) return;
  const { inArray, like, or, sql } = await import("drizzle-orm");
  const db = dbModule.db;
  await db
    .delete(dbModule.transfers)
    .where(
      or(
        like(dbModule.transfers.senderUserId, `${runId}%`),
        like(dbModule.transfers.recipientUserId, `${runId}%`),
      ),
    );
  const queueRows = await db
    .select({ id: dbModule.analystQueue.id })
    .from(dbModule.analystQueue)
    .where(sql`${dbModule.analystQueue.txnId} like ${`${runId}%`}`);
  const queueIds = queueRows.map((row) => row.id);
  if (queueIds.length > 0) {
    await db
      .delete(dbModule.analystDecisions)
      .where(inArray(dbModule.analystDecisions.queueId, queueIds));
    await db.delete(dbModule.analystQueue).where(inArray(dbModule.analystQueue.id, queueIds));
  }

  await db
    .delete(dbModule.fraudAssessments)
    .where(sql`${dbModule.fraudAssessments.subjectId} like ${`${runId}%`}`);
  if (createdMerchantIds.length > 0) {
    await db
      .delete(dbModule.disputes)
      .where(inArray(dbModule.disputes.merchantId, createdMerchantIds));
    await db.delete(dbModule.merchants).where(inArray(dbModule.merchants.id, createdMerchantIds));
  }
  if (createdUserIds.length > 0) {
    await db.delete(dbModule.users).where(inArray(dbModule.users.id, createdUserIds));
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

describe("fraud service DB integration (local dev database)", () => {
  it("scores, queues, disposes and separates simulated from human outcomes", async () => {
    if (!dbModule || !fraudModule) return; // self-skip
    const fraud = fraudModule.createFraudService({ database: dbModule.db });
    const payerId = await makeUser("payer");
    const adminId = await makeUser("admin", "admin");
    const supervisorId = await makeUser("supervisor", "superAdmin");
    const admin = { userId: adminId, role: "admin" };
    const supervisor = { userId: supervisorId, role: "superAdmin" };

    // Ordinary payment -> approve, no queue entry.
    const calm = await fraud.scorePayment(
      { userId: payerId, role: "user" },
      { ...basePayment, amountDzd: 2500, subjectId: `${runId}-calm` },
    );
    expect(calm.decision).toBe("approve");
    expect(calm.queueId).toBeNull();

    // Small-payment burst on a new device -> not approved, queued, logged.
    const burst = await fraud.scorePayment(
      { userId: payerId, role: "user" },
      {
        ...basePayment,
        amountDzd: 800,
        deviceAgeDays: 0,
        subjectId: `${runId}-burst`,
        velocity: { payerTxnCount1h: 8, deviceTxnCount1h: 8, merchantTxnCount1h: 6 },
      },
    );
    expect(burst.decision).not.toBe("approve");
    expect(burst.queueId).not.toBeNull();
    expect(burst.reasonCodes.map((reason) => reason.code)).toContain("RC_NEW_DEVICE");
    const burstAudit = await fraud.getAssessment(admin, burst.assessmentId);
    expect(burstAudit.expectedLossMinor).not.toBeNull();
    expect(burstAudit.expectedLossMinor).toBe(
      burst.expectedLoss ? Math.round(burst.expectedLoss.chosenCostDzd * 100) : null,
    );

    const queued = await fraud.getQueueItem(admin, burst.queueId!);
    expect(queued.status).toBe("pending");
    expect(queued.explanations.length).toBeGreaterThan(0);

    const claimed = await fraud.claimQueueItem(admin, { queueId: burst.queueId! });
    expect(claimed.status).toBe("in_review");
    expect(claimed.assignedAnalystId).toBe(adminId);

    const decided = await fraud.setDisposition(admin, {
      queueId: burst.queueId!,
      disposition: "confirmed_fraud",
      reasonCodes: ["RC_NEW_DEVICE"],
      notes: "integration test",
    });
    expect(decided.status).toBe("decided");
    expect(decided.finalLabel).toBe(1);
    expect(decided.dispositionSource).toBe("analyst");

    // A second case gets a clearly-labelled simulated disposition.
    const second = await fraud.scorePayment(
      { userId: payerId, role: "user" },
      {
        ...basePayment,
        amountDzd: 700,
        deviceAgeDays: 1,
        subjectId: `${runId}-burst-2`,
        velocity: { payerTxnCount1h: 6, deviceTxnCount1h: 6, merchantTxnCount1h: 4 },
      },
    );
    expect(second.queueId).not.toBeNull();
    await fraud.claimQueueItem(admin, { queueId: second.queueId! });
    const simulated = await fraud.setDisposition(admin, {
      queueId: second.queueId!,
      disposition: "legitimate",
      simulated: true,
    });
    expect(simulated.dispositionSource).toBe("simulated");
    expect(simulated.analystId).toBeNull();
    expect(simulated.finalLabel).toBe(0);

    // Supervisor override + reopen keep history in the append-only log.
    const overridden = await fraud.overrideDisposition(supervisor, {
      queueId: burst.queueId!,
      disposition: "legitimate",
      notes: "supervisor review",
    });
    expect(overridden.disposition).toBe("legitimate");
    expect(overridden.finalLabel).toBe(0);

    const reopened = await fraud.reopenQueueItem(supervisor, { queueId: burst.queueId! });
    expect(reopened.status).toBe("in_review");
    expect(reopened.disposition).toBeNull();

    const log = await fraud.listDecisionLog(admin, { queueId: burst.queueId! });
    expect(log.items.length).toBeGreaterThanOrEqual(5);
    expect(log.items.every((entry) => entry.entryHash !== null)).toBe(true);
    expect(log.items.some((entry) => entry.action === "override")).toBe(true);

    // A third case stays confirmed by a human so the human metric is non-zero.
    const third = await fraud.scorePayment(
      { userId: payerId, role: "user" },
      {
        ...basePayment,
        amountDzd: 750,
        deviceAgeDays: 0,
        subjectId: `${runId}-burst-3`,
        velocity: { payerTxnCount1h: 9, deviceTxnCount1h: 9, merchantTxnCount1h: 5 },
      },
    );
    expect(third.queueId).not.toBeNull();
    await fraud.claimQueueItem(admin, { queueId: third.queueId! });
    await fraud.setDisposition(admin, {
      queueId: third.queueId!,
      disposition: "confirmed_fraud",
    });

    const metrics = await fraud.getMetrics(admin, { days: 1 });
    expect(metrics.human.confirmedFraud).toBeGreaterThanOrEqual(1);
    expect(metrics.simulated.legitimate).toBeGreaterThanOrEqual(1);
    expect(metrics.falseAlarms).toBe(metrics.human.legitimate);
  });

  it("re-scores an open queue entry in place and keeps the chain monotonic", async () => {
    if (!dbModule || !fraudModule) return; // self-skip
    // A frozen clock proves occurredAt is forced strictly forward by the chain.
    const frozen = new Date("2026-08-15T12:00:00.000Z");
    const audited: { action: string; entityType: string }[] = [];
    const fraud = fraudModule.createFraudService({
      database: dbModule.db,
      now: () => new Date(frozen),
      audit: {
        record: async (entry) => {
          audited.push({ action: entry.action, entityType: entry.entityType });
          return { id: "test-audit" };
        },
      },
    });
    const payerId = await makeUser("payer-rescore");
    const adminId = await makeUser("admin-rescore", "admin");
    const admin = { userId: adminId, role: "admin" };
    const txnId = `${runId}-rescore`;

    const first = await fraud.scorePayment(
      { userId: payerId, role: "user" },
      {
        ...basePayment,
        amountDzd: 800,
        deviceAgeDays: 0,
        subjectId: txnId,
        velocity: { payerTxnCount1h: 8, deviceTxnCount1h: 8, merchantTxnCount1h: 6 },
      },
    );
    expect(first.queueId).not.toBeNull();

    const second = await fraud.scorePayment(
      { userId: payerId, role: "user" },
      {
        ...basePayment,
        amountDzd: 900,
        deviceAgeDays: 0,
        failedPins1h: 4,
        subjectId: txnId,
        velocity: { payerTxnCount1h: 9, deviceTxnCount1h: 9, merchantTxnCount1h: 7 },
      },
    );
    expect(second.decision).toBe("block");
    expect(second.queueId).toBe(first.queueId);

    const item = await fraud.getQueueItem(admin, first.queueId!);
    expect(item.assessmentId).toBe(second.assessmentId);
    expect(item.score).toBe(second.score);
    expect(item.decision).toBe("block");
    expect(item.priority).toBe(1);
    expect(item.reasonCodes).toEqual([...new Set(second.reasonCodes.map((r) => r.code))]);
    expect(item.explanations).toEqual(second.explanations);

    const log = await fraud.listDecisionLog(admin, { queueId: first.queueId! });
    expect(log.items.map((entry) => entry.action).sort()).toEqual(["import", "rescore"]);
    const verification = dbModule.verifyDecisionChain(log.items);
    expect(verification.valid).toBe(true);
    const ordered = [...log.items].sort(dbModule.compareDecisionChainEntries);
    for (let index = 1; index < ordered.length; index += 1) {
      expect(ordered[index]!.occurredAt.getTime()).toBeGreaterThan(
        ordered[index - 1]!.occurredAt.getTime(),
      );
    }

    await fraud.claimQueueItem(admin, { queueId: first.queueId! });
    await fraud.setDisposition(admin, {
      queueId: first.queueId!,
      disposition: "confirmed_fraud",
    });
    expect(audited.map((entry) => entry.action)).toEqual(
      expect.arrayContaining([
        "fraud.payment_scored",
        "fraud.queue_claimed",
        "fraud.disposition_set",
      ]),
    );
  });

  it("persists a reproducible decision record with expected loss and a read path", async () => {
    if (!dbModule || !fraudModule) return; // self-skip
    const fraud = fraudModule.createFraudService({ database: dbModule.db });
    const payerId = await makeUser("payer-audit");
    const adminId = await makeUser("admin-audit", "admin");
    const admin = { userId: adminId, role: "admin" };
    const deviceId = `${runId}-device-audit`;
    const merchantId = `${runId}-merchant-audit`;
    const result = await fraud.scorePayment(admin, {
      ...basePayment,
      amountDzd: 2500,
      payerUserId: payerId,
      deviceId,
      merchantId,
      ipAddress: "203.0.113.7",
      subjectId: `${runId}-audit`,
      eventTime: "2026-08-15T12:00:00.000Z",
      environment: "production",
    });

    const record = await fraud.getAssessment(admin, result.assessmentId);
    expect(record.eventTime?.toISOString()).toBe("2026-08-15T12:00:00.000Z");
    expect(record.windowDefinition).toMatchObject({
      asOf: "2026-08-15T12:00:00.000Z",
      bounds: "(asOf - span, asOf)",
      linkWindow: "1h",
    });
    expect(record.aggregateHash).toMatch(/^[a-f0-9]{64}$/);
    expect(record.featureVectorHash).toMatch(/^[a-f0-9]{64}$/);
    expect(record.verification).toEqual({
      valid: true,
      aggregateHashMatches: true,
      featureVectorHashMatches: true,
      problems: [],
    });
    // Expected loss is persisted for every DZD decision, approve included.
    expect(record.expectedLossMinor).not.toBeNull();
    expect(record.expectedFraudLossMinor).not.toBeNull();
    expect(record.challengeIntent).toEqual(result.expectedLoss?.challengeIntent ?? null);
    expect(record.calibratedScore).not.toBeNull();
    expect(record.productionProbability).not.toBeNull();
    expect(record.productionProbability!).toBeLessThanOrEqual(record.calibratedScore!);
    expect(record.calibratorVersion).toContain("isotonic");
    expect(record.policySnapshot).toMatchObject({
      modelVersion: result.modelVersion,
      thresholds: result.thresholds,
    });
    // No raw identifier is copied into the model feature vector.
    const features = JSON.stringify(record.aggregateSnapshot) + JSON.stringify(record.reasonCodes);
    expect(features).not.toContain(deviceId);
    expect(features).not.toContain(merchantId);

    await expect(
      fraud.getAssessment({ userId: payerId, role: "user" }, result.assessmentId),
    ).rejects.toThrow();
    await expect(
      fraud.getAssessment(admin, "00000000-0000-4000-8000-000000000000"),
    ).rejects.toThrow(/not found/i);
  });

  it("never lets a backdated score see later assessments (point-in-time)", async () => {
    if (!dbModule || !fraudModule) return; // self-skip
    const fraud = fraudModule.createFraudService({ database: dbModule.db });
    const adminId = await makeUser("admin-pit", "admin");
    const payerId = await makeUser("payer-pit");
    const admin = { userId: adminId, role: "admin" };
    const merchantId = `${runId}-merchant-pit`;
    const deviceId = `${runId}-device-pit`;
    const base = {
      ...basePayment,
      amountDzd: 700,
      payerUserId: payerId,
      merchantId,
      deviceId,
      ipAddress: "198.51.100.9",
    };
    const T = Date.parse("2026-08-15T12:00:00.000Z");
    const at = (offsetMs: number) => new Date(T + offsetMs).toISOString();

    // D is before the cutoff, A is exactly on it, B is after it; C is scored
    // last but backdated to T, so only D may appear in C's 1h windows.
    await fraud.scorePayment(admin, {
      ...base,
      subjectId: `${runId}-pit-d`,
      eventTime: at(-10 * 60_000),
    });
    await fraud.scorePayment(admin, { ...base, subjectId: `${runId}-pit-a`, eventTime: at(0) });
    await fraud.scorePayment(admin, {
      ...base,
      subjectId: `${runId}-pit-b`,
      eventTime: at(30 * 60_000),
    });
    const c = await fraud.scorePayment(admin, {
      ...base,
      subjectId: `${runId}-pit-c`,
      eventTime: at(0),
    });

    const record = await fraud.getAssessment(admin, c.assessmentId);
    const snapshot = record.aggregateSnapshot as {
      entities: { entity: string; windows: Record<string, { count: number }> }[];
    };
    const count = (entity: string, window: string) =>
      snapshot.entities.find((entry) => entry.entity === entity)?.windows[window]?.count;
    expect(count("merchant", "1h")).toBe(1);
    expect(count("device", "1h")).toBe(1);
    expect(count("payer", "1h")).toBe(0);
    expect(count("merchant", "24h")).toBe(1);
    expect(record.verification.valid).toBe(true);
  });

  it("applies a validated cost-matrix override and persists it", async () => {
    if (!dbModule || !fraudModule) return; // self-skip
    const fraud = fraudModule.createFraudService({
      database: dbModule.db,
      costMatrix: { reviewFixedCostDzd: 42 },
    });
    const payerId = await makeUser("payer-matrix");
    const adminId = await makeUser("admin-matrix", "admin");
    const admin = { userId: adminId, role: "admin" };
    const result = await fraud.scorePayment(admin, {
      ...basePayment,
      amountDzd: 1500,
      payerUserId: payerId,
      subjectId: `${runId}-matrix`,
    });
    const record = await fraud.getAssessment(admin, result.assessmentId);
    expect(
      (record.policySnapshot as { costMatrix: Record<string, number> }).costMatrix
        .reviewFixedCostDzd,
    ).toBe(42);
    expect(record.expectedLossMinor).not.toBeNull();
  });

  it("loads trust signals from contacts, the merchant registry and disputes", async () => {
    if (!dbModule || !fraudModule) return; // self-skip
    const db = dbModule.db;
    const fraud = fraudModule.createFraudService({ database: db });
    const payerId = await makeUser("payer-trust");
    const merchantOwnerId = await makeUser("merchant-owner-trust");
    const adminId = await makeUser("admin-trust", "admin");
    const admin = { userId: adminId, role: "admin" };
    const T = new Date("2026-08-15T12:00:00.000Z");
    const before = new Date(T.getTime() - 86_400_000);

    const [merchant] = await db
      .insert(dbModule.merchants)
      .values({
        ownerUserId: merchantOwnerId,
        businessName: "Trust Test Shop",
        slug: `${runId}-trust-shop`,
        email: `${runId}-trust-shop@trustpay.test`,
        status: "active",
      })
      .returning({ id: dbModule.merchants.id });
    createdMerchantIds.push(merchant!.id);
    await db.insert(dbModule.contacts).values({
      userId: payerId,
      contactUserId: merchantOwnerId,
      label: "trusted",
      isTrusted: true,
      createdAt: new Date(T.getTime() - 2 * 86_400_000),
      updatedAt: new Date(T.getTime() - 2 * 86_400_000),
    });
    await db.insert(dbModule.transfers).values({
      senderUserId: payerId,
      recipientUserId: merchantOwnerId,
      currency: "DZD",
      amountMinor: 5000,
      netMinor: 5000,
      idempotencyKey: `${runId}-trust-transfer`,
      createdAt: before,
      updatedAt: before,
    });
    await db.insert(dbModule.disputes).values({
      merchantId: merchant!.id,
      openedByUserId: payerId,
      currency: "DZD",
      amountMinor: 1000,
      reasonCode: "goods_not_received",
      createdAt: before,
      updatedAt: before,
    });
    // One prior assessment gives the merchant a 30-day denominator.
    await db.insert(dbModule.fraudAssessments).values({
      actorUserId: payerId,
      merchantId: merchant!.id,
      amountMinor: 1000,
      currency: "DZD",
      decision: "approve",
      modelDecision: "approve",
      ruleDecision: "approve",
      score: 0.01,
      reviewThreshold: 0.2,
      blockThreshold: 0.6,
      modelName: "test",
      modelVersion: "test",
      eventTime: new Date(T.getTime() - 3_600_000),
      createdAt: before,
    });

    const result = await fraud.scorePayment(admin, {
      ...basePayment,
      amountDzd: 1200,
      payerUserId: payerId,
      merchantId: merchant!.id,
      subjectId: `${runId}-trust`,
      eventTime: T.toISOString(),
    });
    const record = await fraud.getAssessment(admin, result.assessmentId);
    const snapshot = record.policySnapshot as {
      trustSignals: Record<string, unknown>;
      trustNotes: string[];
    };
    expect(snapshot.trustSignals.merchantTrustTier).toBe("trusted");
    expect(snapshot.trustSignals.merchantTrusted).toBe(1);
    expect(snapshot.trustSignals.merchantComplaintRate30d).toBe(1);
    expect(snapshot.trustSignals.beneficiarySeenBefore).toBe(1);
    expect(snapshot.trustSignals.beneficiaryTxnCount).toBe(1);
    expect(snapshot.trustNotes).toContain("no_sim_change_table");
    const codes = record.reasonCodes.map((reason) => reason.code);
    expect(codes).toContain("RC_TRUSTED_MERCHANT");
    expect(codes).not.toContain("RC_NEW_BENEFICIARY");
  });
});
