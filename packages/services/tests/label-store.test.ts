import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import {
  DEFAULT_LABEL_MATURITY_DAYS,
  countNewConfirmations,
  createDriftAlertSource,
  evaluateRetraining,
  findStoredLabelByQueueId,
  fraudLabelStoreReady,
  labelDispositionFromQueue,
  materializeFraudLabels,
  overrideFraudLabel,
  planLabelStoreUpsert,
  planSecondaryReviewSample,
  refreshMaturedLabels,
  reopenFraudLabel,
  selectActiveLearningBatch,
  type DriftAlert,
  type QueueLabelSnapshot,
} from "../src/risk/labels/label-store";
import { labelToTarget, type LabelRecord } from "../src/risk/labels/label-governance";

const DAY = 86_400_000;
const NOW = new Date("2026-09-10T12:00:00.000Z");

function snapshot(overrides: Partial<QueueLabelSnapshot> = {}): QueueLabelSnapshot {
  return {
    queueId: "queue-1",
    status: "pending",
    disposition: null,
    dispositionSource: null,
    decidedAt: null,
    ...overrides,
  };
}

describe("label store planning", () => {
  it("keeps open and non-final outcomes censored, never negative", () => {
    expect(labelDispositionFromQueue(snapshot())).toBe("pending");
    expect(labelDispositionFromQueue(snapshot({ status: "in_review" }))).toBe("pending");
    expect(labelDispositionFromQueue(snapshot({ status: "escalated" }))).toBe("escalated");
    expect(labelDispositionFromQueue(snapshot({ status: "expired" }))).toBe("expired");
    expect(
      labelDispositionFromQueue(
        snapshot({ status: "in_review", disposition: null, reopened: true }),
      ),
    ).toBe("reopened");
    for (const disposition of ["pending", "escalated", "reopened", "expired"] as const) {
      const plan = planLabelStoreUpsert(
        snapshot({
          disposition: disposition === "escalated" ? "escalated" : null,
          status: disposition === "expired" ? "expired" : "in_review",
          decidedAt: NOW,
          reopened: disposition === "reopened",
        }),
        { now: NOW },
      );
      expect(plan.target).toBeNull();
      expect(plan.eligibleForTraining).toBe(false);
      expect(labelToTarget(plan.disposition)).toBeNull();
    }
  });

  it("materialises a final decision with the default maturity window", () => {
    const decidedAt = new Date(NOW.getTime() - 2 * DAY);
    const plan = planLabelStoreUpsert(
      snapshot({
        status: "decided",
        disposition: "confirmed_fraud",
        dispositionSource: "analyst",
        analystId: "analyst-1",
        decidedAt,
      }),
      { now: NOW },
    );
    expect(DEFAULT_LABEL_MATURITY_DAYS).toBe(7);
    expect(plan.target).toBe(1);
    expect(plan.source).toBe("analyst");
    expect(plan.maturityAt?.toISOString()).toBe(
      new Date(decidedAt.getTime() + 7 * DAY).toISOString(),
    );
    // Not mature yet: 2 days < 7 days.
    expect(plan.eligibleForTraining).toBe(false);

    const mature = planLabelStoreUpsert(
      snapshot({
        status: "decided",
        disposition: "legitimate",
        dispositionSource: "analyst",
        analystId: "analyst-1",
        decidedAt: new Date(NOW.getTime() - 8 * DAY),
      }),
      { now: NOW },
    );
    expect(mature.target).toBe(0);
    expect(mature.eligibleForTraining).toBe(true);
  });

  it("censoring also covers an unknown disposition string", () => {
    const plan = planLabelStoreUpsert(
      snapshot({ status: "decided", disposition: "bogus", decidedAt: NOW }),
      { now: NOW },
    );
    expect(plan.disposition).toBe("pending");
    expect(plan.target).toBeNull();
  });

  it("never gives a simulated disposition a target or eligibility", () => {
    for (const disposition of ["confirmed_fraud", "legitimate", "escalated"] as const) {
      const plan = planLabelStoreUpsert(
        snapshot({
          status: "decided",
          disposition,
          dispositionSource: "simulated",
          analystId: null,
          decidedAt: new Date(NOW.getTime() - 30 * DAY),
        }),
        { now: NOW },
      );
      expect(plan.source).toBe("simulated");
      expect(plan.target).toBeNull();
      expect(plan.eligibleForTraining).toBe(false);
      expect(plan.maturityAt).toBeNull();
    }
  });
});

describe("active learning", () => {
  const base = {
    reviewThreshold: 0.2,
    blockThreshold: 0.6,
    decision: "review",
    status: "pending",
  };

  it("ranks the alert closest to a threshold first", () => {
    const rows = selectActiveLearningBatch([
      { ...base, queueId: "far", score: 0.95 },
      { ...base, queueId: "near-block", score: 0.59 },
      { ...base, queueId: "near-review", score: 0.21 },
    ]);
    expect(rows[0]?.queueId).toBe("near-review");
    expect(rows[0]?.uncertainty).toBeGreaterThan(rows[2]?.uncertainty ?? 0);
    expect(rows.map((row) => row.queueId)).toEqual(["near-review", "near-block", "far"]);
  });

  it("boosts model/analyst disagreement and filters by status", () => {
    const rows = selectActiveLearningBatch([
      { ...base, queueId: "agree", score: 0.5, disposition: "confirmed_fraud", decision: "block" },
      { ...base, queueId: "disagree", score: 0.5, disposition: "legitimate", decision: "block" },
      { ...base, queueId: "closed", score: 0.2, status: "decided" },
      { ...base, queueId: "escalated", score: 0.5, disposition: "escalated", decision: "approve" },
    ]);
    expect(rows.map((row) => row.queueId)).toEqual(["disagree", "escalated", "agree"]);
    expect(rows.find((row) => row.queueId === "disagree")?.disagreement).toBe(true);
    expect(rows.find((row) => row.queueId === "closed")).toBeUndefined();
  });

  it("is deterministic and bounded", () => {
    const candidates = Array.from({ length: 20 }, (_, index) => ({
      ...base,
      queueId: `q${index}`,
      score: index / 20,
    }));
    const first = selectActiveLearningBatch(candidates, { limit: 5 });
    const second = selectActiveLearningBatch([...candidates].reverse(), { limit: 5 });
    expect(first.map((row) => row.queueId)).toEqual(second.map((row) => row.queueId));
    expect(first).toHaveLength(5);
  });
});

describe("retraining trigger", () => {
  const lastTrainedAt = new Date(NOW.getTime() - 10 * DAY);
  function label(overrides: Partial<LabelRecord> = {}): LabelRecord {
    return {
      id: "l1",
      queueId: "q1",
      disposition: "confirmed_fraud",
      source: "analyst",
      decidedAt: new Date(NOW.getTime() - 9 * DAY),
      ...overrides,
    };
  }
  const noDrift: DriftAlert[] = [];

  it("counts only mature, non-simulated confirmations since the last training", () => {
    const labels = [
      label({ id: "mature" }),
      label({ id: "immature", decidedAt: new Date(NOW.getTime() - DAY) }),
      label({ id: "simulated", source: "simulated" }),
      label({ id: "legit", disposition: "legitimate" }),
      label({ id: "before-training", decidedAt: new Date(NOW.getTime() - 20 * DAY) }),
    ];
    expect(countNewConfirmations(labels, { since: lastTrainedAt, now: NOW })).toBe(1);
    expect(countNewConfirmations(labels, { since: null, now: NOW })).toBe(2);
  });

  it("combines confirmation volume with the drift-alert interface", () => {
    const base = { lastTrainedAt, now: NOW } as const;
    const watch = evaluateRetraining({
      ...base,
      labels: [],
      driftAlerts: [{ code: "PSI_SCORE", severity: "watch" }],
    });
    expect(watch.shouldRetrain).toBe(false);
    expect(watch.watchAlertCodes).toEqual(["PSI_SCORE"]);

    const alert = evaluateRetraining({
      ...base,
      labels: [],
      driftAlerts: [{ code: "PSI_SCORE", severity: "alert" }],
    });
    expect(alert.shouldRetrain).toBe(true);
    expect(alert.reasons).toEqual(["drift_alert"]);
    expect(alert.driftAlert).toBe(true);

    const confirmations = Array.from({ length: 25 }, (_, index) =>
      label({ id: `l${index}`, queueId: `q${index}` }),
    );
    const volume = evaluateRetraining({
      ...base,
      labels: confirmations,
      driftAlerts: noDrift,
    });
    expect(volume.newConfirmations).toBe(25);
    expect(volume.reasons).toEqual(["confirmation_threshold"]);
  });
});

// ---------------------------------------------------------------------------
// DB-gated integration: self-skips without a local database or before the
// risk-labels migration. Run with:
//   bun --env-file=.env.local --conditions=react-server test tests/label-store.test.ts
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
    // CI provides Postgres; a connection failure must fail, not self-skip.
    if (process.env.CI === "true") throw error;
    dbModule = null;
  }
});

afterAll(async () => {
  if (!dbModule || createdQueueIds.length === 0) return;
  const { sql } = await import("drizzle-orm");
  const db = dbModule.db;
  await db.execute(
    sql`delete from fraud_label_reviews where queue_id in (${sql.join(
      createdQueueIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    )})`,
  );
  await db.execute(
    sql`delete from fraud_label_store where queue_id in (${sql.join(
      createdQueueIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    )})`,
  );
  await db.execute(
    sql`delete from analyst_decisions where queue_id in (${sql.join(
      createdQueueIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    )})`,
  );
  await db.execute(
    sql`delete from analyst_queue where id in (${sql.join(
      createdQueueIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    )})`,
  );
  if (createdUserIds.length > 0) {
    await db.execute(
      sql`delete from users where id in (${sql.join(
        createdUserIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
  }
});

describe("label store DB integration (local dev database)", () => {
  it("materialises labels and rejects simulated negatives at the database level", async () => {
    if (!dbModule) return; // self-skip
    const { sql } = await import("drizzle-orm");
    const db = dbModule.db;
    if (!(await fraudLabelStoreReady(db))) {
      // The migration has not landed yet; the pure tests above still cover the rules.
      expect(await fraudLabelStoreReady(db)).toBe(false);
      return;
    }

    const supervisorId = `label-supervisor-${Date.now()}`;
    await db.execute(
      sql`insert into users (id, name, email) values (${supervisorId}, ${supervisorId}, ${`${supervisorId}@example.test`}) on conflict (id) do nothing`,
    );
    createdUserIds.push(supervisorId);

    const txnId = `label-test-${Date.now()}`;
    const inserted = await db.execute(
      sql`insert into analyst_queue (txn_id, decision, status) values (${txnId}, 'review', 'decided') returning id`,
    );
    const queueId = (inserted.rows as { id: string }[])[0]!.id;
    createdQueueIds.push(queueId);

    const result = await materializeFraudLabels(db, { now: NOW, limit: 10 });
    expect(result.upserted).toBeGreaterThan(0);

    // A simulated negative must be rejected by the check constraint.
    // (Wrap the query: the driver returns a thenable, not a native Promise.)
    await expect(
      (async () => {
        await db.execute(
          sql`insert into fraud_label_store (queue_id, disposition, source, target, eligible_for_training) values (${queueId}::uuid, 'legitimate', 'simulated', 0, true)`,
        );
      })(),
    ).rejects.toThrow();

    await reopenFraudLabel(db, { queueId, now: NOW });
    const reopened = await db.execute(
      sql`select disposition, target, eligible_for_training from fraud_label_store where queue_id = ${queueId}::uuid`,
    );
    expect(reopened.rows[0]).toMatchObject({
      disposition: "reopened",
      target: null,
      eligible_for_training: false,
    });

    await overrideFraudLabel(db, {
      queueId,
      disposition: "confirmed_fraud",
      analystId: supervisorId,
      decidedAt: new Date(NOW.getTime() - 10 * DAY),
      now: NOW,
    });
    const overridden = await db.execute(
      sql`select disposition, target, eligible_for_training from fraud_label_store where queue_id = ${queueId}::uuid`,
    );
    expect(overridden.rows[0]).toMatchObject({
      disposition: "confirmed_fraud",
      target: 1,
      eligible_for_training: true,
    });

    // The maturity job only promotes labels whose window elapsed; force the
    // flag off first so the refresh has something to do.
    await db.execute(
      sql`update fraud_label_store set eligible_for_training = false where queue_id = ${queueId}::uuid`,
    );
    const refreshed = await refreshMaturedLabels(db, { now: NOW });
    expect(refreshed.matured).toBeGreaterThan(0);
    const stored = await findStoredLabelByQueueId(db, queueId);
    expect(stored?.eligibleForTraining).toBe(true);
    expect(stored?.target).toBe(1);

    // Secondary-review sampling selects decided, non-simulated labels.
    const sample = await planSecondaryReviewSample(db, { rate: 1, limit: 1_000 });
    expect(sample.some((entry) => entry.queueId === queueId)).toBe(true);

    // The retraining drift source is the persisted alert table.
    const driftAlerts = await createDriftAlertSource(db).listActiveAlerts(NOW);
    expect(Array.isArray(driftAlerts)).toBe(true);
  });
});
