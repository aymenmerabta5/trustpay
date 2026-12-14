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
  const { inArray, sql } = await import("drizzle-orm");
  const db = dbModule.db;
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
});
