import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import {
  aggregateCaseReasons,
  assignFraudCase,
  buildTopReasonsByQueueId,
  caseCandidateFromQueueRow,
  claimFraudCase,
  closeFraudCase,
  fraudCaseTablesReady,
  getPersistedCase,
  listFraudCaseItems,
  listPersistedCases,
  materializeFraudCases,
  planCaseMaterialization,
  type QueueCaseRow,
} from "../src/risk/cases/case-store";
import { groupAlertsIntoCases, type CaseCandidate } from "../src/risk/cases/case-model";
import { buildFraudFeatures } from "../src/risk/fraud/features";
import { FRAUD_MODEL_BUNDLE, FRAUD_THRESHOLDS } from "../src/risk/fraud/model";
import { assessFraud } from "../src/risk/fraud/policy";

function candidate(overrides: Partial<CaseCandidate> & { queueId: string }): CaseCandidate {
  return {
    txnId: `txn-${overrides.queueId}`,
    payerIdHash: null,
    deviceIdHash: null,
    merchantIdHash: null,
    beneficiaryIdHash: null,
    amountMinor: 10_000,
    score: 0.5,
    expectedLossMinor: 100_000,
    flaggedAt: "2026-01-01T00:00:00.000Z",
    status: "pending",
    reasonCodes: [],
    ...overrides,
  };
}

const NOW = new Date("2026-01-02T00:00:00.000Z");

describe("queue row mapping", () => {
  it("hashes raw identifiers and treats blanks as absent", () => {
    const queueId = randomUUID();
    const row: QueueCaseRow = {
      queueId,
      txnId: "txn-1",
      status: "pending",
      flaggedAt: NOW,
      score: 0.7,
      expectedLossMinor: 12_345,
      reasonCodes: ["RC_NEW_DEVICE"],
      assignedAnalystId: "analyst-1",
      claimedAt: new Date("2026-01-01T12:00:00.000Z"),
      assessmentId: randomUUID(),
      payerUserId: "user-1",
      merchantId: "merchant-1",
      deviceId: "device-1",
      beneficiaryId: "   ",
      amountMinor: 999,
    };
    const mapped = caseCandidateFromQueueRow(row);
    expect(mapped.queueId).toBe(queueId);
    expect(mapped.payerIdHash).toMatch(/^[0-9a-f]{64}$/);
    expect(mapped.payerIdHash).not.toBe("user-1");
    expect(mapped.beneficiaryIdHash).toBeNull();
    expect(mapped.merchantIdHash).toMatch(/^[0-9a-f]{64}$/);
    expect(mapped.claimedAt).toEqual(row.claimedAt);
    // Same identifier -> same hash, different entity kinds do not collide.
    expect(caseCandidateFromQueueRow({ ...row, beneficiaryId: null }).payerIdHash).toBe(
      mapped.payerIdHash,
    );
    expect(mapped.deviceIdHash).not.toBe(mapped.payerIdHash);
  });
});

describe("case materialisation plan", () => {
  const groups = groupAlertsIntoCases(
    [
      candidate({ queueId: "q1", deviceIdHash: "device-1", reasonCodes: ["RC_NEW_DEVICE"] }),
      candidate({ queueId: "q2", deviceIdHash: "device-1", expectedLossMinor: 50_000 }),
      candidate({ queueId: "q3", payerIdHash: "payer-3" }),
    ],
    { now: NOW },
  );

  it("plans one upsert per case, one link per alert and closes stale cases", () => {
    const reasons = new Map([
      ["q1", [{ code: "device_is_new", label: "New device", source: "model", contribution: 2 }]],
      [
        "q2",
        [
          { code: "device_is_new", label: "New device", source: "model", contribution: 0.2 },
          { code: "RC_VELOCITY_1H", label: "Velocity", source: "rule", contribution: 1 },
        ],
      ],
    ]);
    const plan = planCaseMaterialization(
      groups,
      [
        { caseKey: "device:device-1", status: "open", itemQueueIds: ["q1"] },
        { caseKey: "payer:gone", status: "open", itemQueueIds: ["q9"] },
        { caseKey: "payer:closed", status: "closed" },
      ],
      { topReasonsByQueueId: reasons },
    );

    expect(plan.upserts.map((entry) => entry.caseKey).sort()).toEqual(
      ["device:device-1", "payer:payer-3"].sort(),
    );
    const deviceCase = plan.upserts.find((entry) => entry.caseKey === "device:device-1")!;
    expect(deviceCase.itemCount).toBe(2);
    expect(deviceCase.expectedLossMinor).toBe(150_000);
    expect(deviceCase.topReasons.map((reason) => reason.code)).toEqual([
      "device_is_new",
      "RC_VELOCITY_1H",
    ]);
    expect(plan.links.map((link) => link.queueId).sort()).toEqual(["q1", "q2", "q3"]);
    expect(new Set(plan.links.map((link) => link.queueId)).size).toBe(3);
    expect(plan.closeCaseKeys).toEqual(["payer:gone"]);
  });

  it("falls back to the case's own reason codes when no explanation map is supplied", () => {
    const reasons = aggregateCaseReasons(
      groups.find((group) => group.caseId === "device:device-1")!.items,
    );
    expect(reasons[0]?.code).toBe("RC_NEW_DEVICE");
    expect(reasons[0]?.contribution).toBe(0);
  });

  it("explains each queue payment from its persisted assessment evidence", () => {
    const layout = FRAUD_MODEL_BUNDLE.pipeline;
    const features = buildFraudFeatures(
      {
        amountDzd: 800,
        channel: "mobile",
        merchantSectorNaa: "G",
        merchantWilaya: "Alger",
        scfRevenueAccount: "700",
        payerHomeWilaya: "Alger",
        ipWilaya: "Alger",
        deviceOs: "android",
        deviceAgeDays: 0,
        failedPins1h: 0,
        eventTime: "2026-08-15T12:00:00+01:00",
        payerTxnCount1h: 8,
        payerAmountSum1h: 6400,
        deviceTxnCount1h: 8,
        merchantTxnCount1h: 6,
      },
      layout,
    ).values;
    const score = 0.34;
    const assessment = assessFraud({
      score,
      values: features,
      policy: { thresholds: FRAUD_THRESHOLDS, modelVersion: "test" },
    });
    const queueId = randomUUID();
    const row: QueueCaseRow = {
      queueId,
      txnId: "txn-explain",
      status: "pending",
      flaggedAt: NOW,
      score,
      expectedLossMinor: 10_000,
      reasonCodes: ["RC_NEW_DEVICE"],
      assignedAnalystId: null,
      claimedAt: null,
      assessmentId: randomUUID(),
      payerUserId: "user-1",
      merchantId: null,
      deviceId: "device-1",
      beneficiaryId: null,
      amountMinor: 80_000,
      features,
      assessmentReasonCodes: assessment.reasonCodes,
      reviewThreshold: FRAUD_THRESHOLDS.review,
      blockThreshold: FRAUD_THRESHOLDS.block,
      modelDecision: assessment.modelDecision,
      ruleDecision: assessment.ruleDecision,
    };
    const explained = buildTopReasonsByQueueId([
      row,
      { ...row, queueId: randomUUID(), features: null },
    ]);
    expect(explained.size).toBe(1);
    expect(explained.get(queueId)).toHaveLength(3);
    for (const reason of explained.get(queueId) ?? []) {
      expect(typeof reason.code).toBe("string");
      expect(Number.isFinite(reason.contribution)).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// DB-gated integration: self-skips without a local database or before the
// risk-cases migration. Run with:
//   bun --env-file=.env.local --conditions=react-server test tests/case-store.test.ts
// ---------------------------------------------------------------------------

type DbModule = typeof import("@repo/database");
let dbModule: DbModule | null = null;
const createdQueueIds: string[] = [];
const createdUserIds: string[] = [];

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);
  } catch (error) {
    // In CI a Postgres service is provided: a connection failure is a real
    // failure, never a silent self-skip.
    if (process.env.CI === "true") throw error;
    dbModule = null;
  }
});

afterAll(async () => {
  if (!dbModule || createdQueueIds.length === 0) return;
  const { sql } = await import("drizzle-orm");
  const db = dbModule.db;
  const ids = sql.join(
    createdQueueIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  await db.execute(sql`delete from fraud_case_items where queue_id in (${ids})`);
  await db.execute(sql`delete from fraud_cases where case_key like 'device:case-test-%'`);
  await db.execute(sql`delete from analyst_queue where id in (${ids})`);
  if (createdUserIds.length > 0) {
    const userIds = sql.join(
      createdUserIds.map((id) => sql`${id}`),
      sql`, `,
    );
    await db.execute(sql`delete from users where id in (${userIds})`);
  }
});

describe("case store DB integration (local dev database)", () => {
  it("materialises, lists, claims, assigns and closes a case", async () => {
    if (!dbModule) return; // self-skip
    const { sql } = await import("drizzle-orm");
    const db = dbModule.db;
    if (!(await fraudCaseTablesReady(db))) {
      // Migration has not landed; the pure plan tests above still cover the logic.
      expect(await fraudCaseTablesReady(db)).toBe(false);
      return;
    }

    // The case tables reference users: create two ephemeral analysts instead of
    // assuming a seeded id exists.
    const stamp = Date.now();
    const analystOne = `case-analyst-1-${stamp}`;
    const analystTwo = `case-analyst-2-${stamp}`;
    for (const userId of [analystOne, analystTwo]) {
      await db.execute(
        sql`insert into users (id, name, email) values (${userId}, ${userId}, ${`${userId}@example.test`}) on conflict (id) do nothing`,
      );
      createdUserIds.push(userId);
    }

    const txnId = `case-test-${stamp}`;
    const inserted = await db.execute(
      sql`insert into analyst_queue (txn_id, decision, status) values (${txnId}, 'review', 'pending') returning id`,
    );
    const queueId = (inserted.rows as { id: string }[])[0]!.id;
    createdQueueIds.push(queueId);

    const groups = groupAlertsIntoCases(
      [candidate({ queueId, deviceIdHash: `case-test-${txnId}`, status: "pending" })],
      { now: NOW },
    );
    const result = await materializeFraudCases(db, groups, { now: NOW });
    expect(result.casesUpserted).toBe(1);
    expect(result.itemsLinked).toBe(1);

    const cases = await listPersistedCases(db, { limit: 10 });
    const persisted = cases.find((entry) => entry.caseKey.startsWith("device:case-test-"));
    expect(persisted).toBeDefined();
    expect(persisted?.itemCount).toBe(1);
    expect(persisted?.updatedAt).toBeInstanceOf(Date);

    const one = await getPersistedCase(db, persisted!.caseKey);
    expect(one?.caseKey).toBe(persisted!.caseKey);
    const items = await listFraudCaseItems(db, persisted!.caseKey);
    expect(items.map((item) => item.queueId)).toEqual([queueId]);

    const claimed = await claimFraudCase(db, {
      caseKey: persisted!.caseKey,
      analystId: analystOne,
      now: NOW,
    });
    expect(claimed.status).toBe("in_review");
    expect(claimed.assignedAnalystId).toBe(analystOne);
    expect(claimed.claimedAt).not.toBeNull();

    const assigned = await assignFraudCase(db, {
      caseKey: persisted!.caseKey,
      analystId: analystTwo,
      now: NOW,
    });
    expect(assigned.assignedAnalystId).toBe(analystTwo);

    const closed = await closeFraudCase(db, {
      caseKey: persisted!.caseKey,
      disposition: "confirmed_fraud",
      now: NOW,
    });
    expect(closed.status).toBe("closed");
    expect(closed.disposition).toBe("confirmed_fraud");
  });
});
