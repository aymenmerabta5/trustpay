import { afterAll, beforeAll, describe, expect, it } from "bun:test";

// ---------------------------------------------------------------------------
// DB-gated integration for the point-in-time velocity loader. Self-skips
// without a local database (same pattern as fraud-service.test.ts).
//   bun --env-file=../../.env.local --conditions=react-server test \
//     tests/fraud-velocity-loader.test.ts
// ---------------------------------------------------------------------------

type DbModule = typeof import("@repo/database");
type LoaderModule = typeof import("../src/risk/fraud/velocity-loader");

let dbModule: DbModule | null = null;
let loader: LoaderModule | null = null;
const runId = `velocity-test-${Date.now()}`;
const createdUserIds: string[] = [];
const asOf = new Date("2026-09-01T12:00:00.000Z");
const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    loader = (await import("../src/risk/fraud/velocity-loader")) as LoaderModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);
  } catch {
    dbModule = null;
    loader = null;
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
  await db
    .delete(dbModule.fraudAssessments)
    .where(
      or(
        like(dbModule.fraudAssessments.actorUserId, `${runId}%`),
        sql`${dbModule.fraudAssessments.deviceId} like ${`${runId}%`}`,
        sql`${dbModule.fraudAssessments.merchantId} like ${`${runId}%`}`,
      ),
    );
  if (createdUserIds.length > 0) {
    await db.delete(dbModule.users).where(inArray(dbModule.users.id, createdUserIds));
  }
});

async function makeUser(label: string): Promise<string> {
  const id = `${runId}-${label}`;
  createdUserIds.push(id);
  await dbModule!.db.insert(dbModule!.users).values({
    id,
    name: label,
    email: `${id}@trustpay.test`,
    emailVerified: true,
  });
  return id;
}

describe("velocity loader (local dev database)", () => {
  it("aggregates in SQL with strictly-before, half-open windows", async () => {
    if (!dbModule || !loader) return; // self-skip
    const db = dbModule.db;
    const payer = await makeUser("payer");
    const other = await makeUser("other");
    const beneficiary = await makeUser("beneficiary");
    const device = `${runId}-device`;
    const merchant = `${runId}-merchant`;
    const ip = `${runId}-ip`;
    const qr = `${runId}-qr`;

    const transfer = (sender: string, recipient: string, at: Date, amountMinor = 100) => ({
      senderUserId: sender,
      recipientUserId: recipient,
      currency: "DZD",
      amountMinor,
      netMinor: amountMinor,
      idempotencyKey: `${runId}-${at.getTime()}-${Math.random().toString(36).slice(2)}`,
      createdAt: at,
      updatedAt: at,
    });
    await db.insert(dbModule.transfers).values([
      transfer(payer, beneficiary, new Date(asOf.getTime() - 30 * MINUTE)),
      transfer(payer, beneficiary, new Date(asOf.getTime() - 2 * HOUR), 200),
      // Exactly at asOf and in the future must never count.
      transfer(payer, beneficiary, asOf),
      transfer(payer, beneficiary, new Date(asOf.getTime() + HOUR)),
      transfer(payer, beneficiary, new Date(asOf.getTime() - 8 * DAY)),
      // 600 rows prove the old 500-row cap is gone.
      ...Array.from({ length: 600 }, (_, index) =>
        transfer(payer, beneficiary, new Date(asOf.getTime() - 50 * MINUTE + index * 1000), 1),
      ),
      transfer(other, beneficiary, new Date(asOf.getTime() - 10 * MINUTE)),
    ]);

    const assessment = (input: {
      actor: string;
      at: Date;
      eventTime?: Date;
      withMerchant?: boolean;
      withDevice?: boolean;
    }) => ({
      actorUserId: input.actor,
      merchantId: input.withMerchant ? merchant : null,
      deviceId: input.withDevice ? device : null,
      ipAddress: ip,
      subjectId: qr,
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
      eventTime: input.eventTime ?? input.at,
      createdAt: input.at,
    });
    await db.insert(dbModule.fraudAssessments).values([
      assessment({
        actor: payer,
        at: new Date(asOf.getTime() - 20 * MINUTE),
        withMerchant: true,
        withDevice: true,
      }),
      assessment({
        actor: other,
        at: new Date(asOf.getTime() - 10 * MINUTE),
        withDevice: true,
      }),
      // Backdated event: event_time is old even though it was written now.
      assessment({
        actor: payer,
        at: new Date(),
        eventTime: new Date(asOf.getTime() - 30 * MINUTE),
        withMerchant: true,
        withDevice: true,
      }),
      // Exactly at asOf and after it: excluded.
      assessment({ actor: payer, at: asOf, withMerchant: true }),
      assessment({
        actor: payer,
        at: new Date(),
        eventTime: new Date(asOf.getTime() + HOUR),
        withMerchant: true,
      }),
      // Older than 1h: only in the 24h / 7d windows.
      assessment({
        actor: payer,
        at: new Date(asOf.getTime() - 2 * HOUR),
        withMerchant: true,
      }),
    ]);

    const loaded = await loader.loadVelocitySnapshot(db, {
      asOf,
      subject: {
        payerId: payer,
        deviceId: device,
        merchantId: merchant,
        beneficiaryId: beneficiary,
        ip,
        qrId: qr,
      },
    });
    const window = (entity: string, label: string) =>
      loaded.snapshot.entities.find((entry) => entry.entity === entity)?.windows[label];

    expect(window("payer", "1h")?.count).toBe(601);
    expect(window("payer", "1h")?.amountDzd).toBeCloseTo(7, 6);
    expect(window("payer", "24h")?.count).toBe(602);
    expect(window("payer", "7d")?.count).toBe(602);
    expect(window("beneficiary", "1h")?.count).toBe(602);
    expect(window("beneficiary", "7d")?.count).toBe(603);

    // Real per-device aggregate, not a copy of the payer count.
    expect(window("device", "1h")?.count).toBe(3);
    expect(window("device", "1h")?.count).not.toBe(window("payer", "1h")?.count);
    // Exactly at asOf is excluded; the older row only counts in 24h.
    expect(window("merchant", "1h")?.count).toBe(2);
    expect(window("merchant", "24h")?.count).toBe(3);

    expect(loaded.snapshot.burst.count).toBe(601);
    expect(loaded.snapshot.burst.medianInterArrivalMs).not.toBeNull();
    expect(loaded.policyValues.velocity_shared_device_payers).toBe(2);
    expect(loaded.policyValues.velocity_shared_ip_payers).toBe(2);
    expect(loaded.policyValues.payer_txn_count_7d).toBe(602);

    // Identifiers are hashed, never persisted in the clear.
    const serialized = JSON.stringify(loaded.snapshot);
    for (const raw of [payer, other, beneficiary, device, ip, qr]) {
      expect(serialized).not.toContain(raw);
    }

    expect(loaded.windowDefinition.bounds).toBe("(asOf - span, asOf)");
    expect(loaded.windowDefinition.windows.map((entry) => entry.label)).toEqual([
      "1m",
      "1h",
      "24h",
      "7d",
    ]);
  });
});
