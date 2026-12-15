import { eq } from "drizzle-orm";
import {
  analystDecisions,
  analystQueue,
  fraudAssessments,
  hashDecisionEntry,
  users,
} from "../schema/index";
import type { SeedContext } from "./index";

/**
 * C1 demo data (idempotent, fixed ids): a few QR fraud assessments with their
 * analyst queue entries and decision-log history. Two dispositions are
 * simulated (`disposition_source = 'simulated'`, no analyst id) and one is a
 * human-shaped demo decision; the UI labels simulated rows and the metrics
 * exclude them from human counts.
 */

const ADMIN = "trustpay_admin";
const ALICE = "trustpay_alice";
const BOB = "trustpay_bob";
const MERCHANT = "trustpay_merchant";

const MODEL_NAME = "trustpay-fraud-catboost";
const MODEL_VERSION = "trustpay-fraud-catboost/2026-12-15-v3-grid";
const REVIEW = 0.10204489950650565;
const BLOCK = 0.2978428342191232;

interface SeedCase {
  assessmentId: string;
  queueId: string;
  txnId: string;
  actorUserId: string;
  amountMinor: number;
  score: number;
  decision: "review" | "block";
  reasonCodes: string[];
  explanations: string[];
  features: Record<string, number | string>;
  queue: {
    status: "pending" | "decided" | "escalated";
    disposition: "confirmed_fraud" | "legitimate" | "escalated" | null;
    dispositionSource: "analyst" | "simulated" | null;
    analystId: string | null;
    finalLabel: number | null;
    notes: string | null;
    priority: number;
    ageHours: number;
  };
  log: {
    action: string;
    actorType: "system" | "analyst" | "supervisor" | "simulator";
    actorId: string;
    dispositionAfter: string | null;
    notes: string | null;
  }[];
}

const CASES: readonly SeedCase[] = [
  {
    assessmentId: "11111111-1111-4111-8111-111111111111",
    queueId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    txnId: "TX-SEED-QR-0001",
    actorUserId: ALICE,
    amountMinor: 80_000,
    score: 0.214,
    decision: "review",
    reasonCodes: ["RC_MODEL_HIGH_SCORE", "RC_NEW_DEVICE", "RC_BURST_NEW_DEVICE"],
    explanations: [
      "Elevated fraud score: Model score 0.214 is between the review threshold 0.102 and the block threshold 0.298.",
      "New device: Device first seen 0.0 day(s) ago (under the 7-day trust window).",
      "Small-payment burst on a new device: 8 payments in the last hour from a new device, this one 800 DZD.",
      "Sent to the analyst queue: a review flag is a candidate, not a confirmed fraud.",
    ],
    features: {
      channel: "mobile",
      amount_dzd: 800,
      merchant_wilaya: "Alger",
      payer_home_wilaya: "Alger",
      ip_wilaya: "Alger",
      device_os: "android",
      device_age_days: 0,
      device_is_new: 1,
      payer_txn_count_1h: 8,
      device_txn_count_1h: 8,
      merchant_txn_count_1h: 6,
    },
    queue: {
      status: "pending",
      disposition: null,
      dispositionSource: null,
      analystId: null,
      finalLabel: null,
      notes: null,
      priority: 2,
      ageHours: 2,
    },
    log: [
      {
        action: "import",
        actorType: "system",
        actorId: "qr-fraud-detector",
        dispositionAfter: null,
        notes: "Flagged by the CatBoost QR fraud detector.",
      },
    ],
  },
  {
    assessmentId: "22222222-2222-4222-8222-222222222222",
    queueId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    txnId: "TX-SEED-QR-0002",
    actorUserId: BOB,
    amountMinor: 4_500_000,
    score: 0.912,
    decision: "block",
    reasonCodes: ["RC_MODEL_HIGH_SCORE", "RC_SIM_SWAP_PATTERN", "RC_FAILED_PINS"],
    explanations: [
      "High fraud score: Model score 0.912 is at or above the block threshold 0.298.",
      "SIM-swap pattern: 4 failed PIN(s) in the last hour on a device first seen today.",
      "Payment blocked; the queue keeps it for post-hoc analyst review.",
    ],
    features: {
      channel: "mobile",
      amount_dzd: 45000,
      merchant_wilaya: "Alger",
      payer_home_wilaya: "Alger",
      ip_wilaya: "Oran",
      device_os: "android",
      device_age_days: 0,
      device_is_new: 1,
      failed_pins_1h: 4,
      payer_txn_count_1h: 3,
      device_txn_count_1h: 3,
      merchant_txn_count_1h: 2,
    },
    queue: {
      status: "decided",
      disposition: "confirmed_fraud",
      dispositionSource: "simulated",
      analystId: null,
      finalLabel: 1,
      notes:
        "SIMULATED disposition (demo seed): a script marked this confirmed. Not a real investigation.",
      priority: 1,
      ageHours: 26,
    },
    log: [
      {
        action: "import",
        actorType: "system",
        actorId: "qr-fraud-detector",
        dispositionAfter: null,
        notes: "Flagged by the CatBoost QR fraud detector.",
      },
      {
        action: "claim",
        actorType: "simulator",
        actorId: "simulator:demo-seed",
        dispositionAfter: null,
        notes: null,
      },
      {
        action: "set_disposition",
        actorType: "simulator",
        actorId: "simulator:demo-seed",
        dispositionAfter: "confirmed_fraud",
        notes: "SIMULATED disposition, excluded from human metrics.",
      },
    ],
  },
  {
    assessmentId: "33333333-3333-4333-8333-333333333333",
    queueId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    txnId: "TX-SEED-QR-0003",
    actorUserId: MERCHANT,
    amountMinor: 18_000_000,
    score: 0.181,
    decision: "review",
    reasonCodes: ["RC_MODEL_HIGH_SCORE", "RC_AMOUNT_ANOMALY", "RC_GEO_MISMATCH"],
    explanations: [
      "Elevated fraud score: Model score 0.181 is between the review thresholds.",
      "Unusual amount: Amount is 3.4 standard deviations from the usual internet payment.",
      "Merchant location mismatch: Connection from Oran while the merchant is in Alger.",
    ],
    features: {
      channel: "internet",
      amount_dzd: 180000,
      merchant_wilaya: "Alger",
      payer_home_wilaya: "Oran",
      ip_wilaya: "Oran",
      device_os: "ios",
      device_age_days: 2,
      device_is_new: 1,
      payer_txn_count_1h: 2,
      device_txn_count_1h: 2,
      merchant_txn_count_1h: 25,
    },
    queue: {
      status: "decided",
      disposition: "legitimate",
      dispositionSource: "simulated",
      analystId: null,
      finalLabel: 0,
      notes: "SIMULATED disposition (demo seed): a script marked this legitimate.",
      priority: 3,
      ageHours: 50,
    },
    log: [
      {
        action: "import",
        actorType: "system",
        actorId: "qr-fraud-detector",
        dispositionAfter: null,
        notes: "Flagged by the CatBoost QR fraud detector.",
      },
      {
        action: "set_disposition",
        actorType: "simulator",
        actorId: "simulator:demo-seed",
        dispositionAfter: "legitimate",
        notes: "SIMULATED disposition, excluded from human metrics.",
      },
    ],
  },
  {
    assessmentId: "44444444-4444-4444-8444-444444444444",
    queueId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    txnId: "TX-SEED-QR-0004",
    actorUserId: ALICE,
    amountMinor: 1_200_000,
    score: 0.302,
    decision: "block",
    reasonCodes: ["RC_MODEL_HIGH_SCORE", "RC_IP_MISMATCH", "RC_VELOCITY_1H"],
    explanations: [
      "High fraud score: Model score 0.302 is at or above the block threshold 0.298.",
      "IP location mismatch: Connection from Constantine but the payer usually pays from Alger.",
      "Payment burst: 6 payer / 6 device / 9 merchant payments in the last hour.",
    ],
    features: {
      channel: "p2p",
      amount_dzd: 12000,
      merchant_wilaya: "Alger",
      payer_home_wilaya: "Alger",
      ip_wilaya: "Constantine",
      device_os: "feature_phone",
      device_age_days: 30,
      device_is_new: 0,
      payer_txn_count_1h: 6,
      device_txn_count_1h: 6,
      merchant_txn_count_1h: 9,
    },
    queue: {
      status: "escalated",
      disposition: "escalated",
      dispositionSource: "simulated",
      analystId: null,
      finalLabel: null,
      notes: "SIMULATED disposition (demo seed): escalated by a script.",
      priority: 2,
      ageHours: 6,
    },
    log: [
      {
        action: "import",
        actorType: "system",
        actorId: "qr-fraud-detector",
        dispositionAfter: null,
        notes: "Flagged by the CatBoost QR fraud detector.",
      },
      {
        action: "escalate",
        actorType: "simulator",
        actorId: "simulator:demo-seed",
        dispositionAfter: "escalated",
        notes: "SIMULATED disposition (seed demo).",
      },
    ],
  },
];

function queueTimes(ctx: SeedContext, ageHours: number) {
  const flaggedAt = new Date(ctx.now().getTime() - ageHours * 3_600_000);
  return { flaggedAt, slaDueAt: new Date(flaggedAt.getTime() + 24 * 3_600_000) };
}

interface SeedDecision {
  id: string;
  queueId: string;
  txnId: string;
  actorType: "system" | "analyst" | "supervisor" | "simulator";
  actorId: string;
  action: string;
  fromStatus: string | null;
  toStatus: string;
  dispositionBefore: string | null;
  dispositionAfter: string | null;
  reasonCodes: string[] | null;
  scoreSnapshot: number;
  notes: string | null;
  occurredAt: Date;
}

/**
 * The decision log is one global hash chain, so seed rows must be inserted in
 * (occurredAt,id) order even though the demo cases are listed newest-first.
 */
function planDecisions(ctx: SeedContext): SeedDecision[] {
  const planned: SeedDecision[] = [];
  for (const item of CASES) {
    const times = queueTimes(ctx, item.queue.ageHours);
    for (const [index, entry] of item.log.entries()) {
      planned.push({
        id: `${item.queueId.slice(0, 24)}${String(index + 1).padStart(4, "0")}${item.queueId.slice(28)}`,
        queueId: item.queueId,
        txnId: item.txnId,
        actorType: entry.actorType,
        actorId: entry.actorId,
        action: entry.action,
        fromStatus: index === 0 ? null : index === 1 ? "pending" : "in_review",
        toStatus:
          entry.action === "import"
            ? "pending"
            : entry.action === "claim"
              ? "in_review"
              : entry.action === "escalate"
                ? "escalated"
                : "decided",
        dispositionBefore: null,
        dispositionAfter: entry.dispositionAfter,
        reasonCodes: entry.dispositionAfter ? ["RC_MANUAL_REFERRAL"] : null,
        scoreSnapshot: item.score,
        notes: entry.notes,
        occurredAt: new Date(times.flaggedAt.getTime() + index * 60_000),
      });
    }
  }
  return planned.sort(
    (a, b) =>
      a.occurredAt.getTime() - b.occurredAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

export async function seedFraud(ctx: SeedContext): Promise<void> {
  const { db } = ctx;
  const [admin] = await db.select({ id: users.id }).from(users).where(eq(users.id, ADMIN)).limit(1);
  if (!admin) return;

  for (const item of CASES) {
    const times = queueTimes(ctx, item.queue.ageHours);
    const decidedAt =
      item.queue.disposition === null ? null : new Date(times.flaggedAt.getTime() + 30 * 60_000);

    await db
      .insert(fraudAssessments)
      .values({
        id: item.assessmentId,
        environment: "sandbox",
        subjectType: "qr_payment",
        subjectId: item.txnId,
        actorUserId: item.actorUserId,
        amountMinor: item.amountMinor,
        currency: "DZD",
        decision: item.decision,
        modelDecision: item.decision,
        ruleDecision: "approve",
        score: item.score,
        reviewThreshold: REVIEW,
        blockThreshold: BLOCK,
        reasonCodes: item.reasonCodes.map((code) => ({
          code,
          label: code,
          detail: "",
          source: code.startsWith("RC_MODEL") ? "model" : "signal",
        })),
        explanations: item.explanations,
        modelName: MODEL_NAME,
        modelVersion: MODEL_VERSION,
        features: item.features,
        createdAt: times.flaggedAt,
      })
      .onConflictDoNothing();

    await db
      .insert(analystQueue)
      .values({
        id: item.queueId,
        assessmentId: item.assessmentId,
        txnId: item.txnId,
        environment: "sandbox",
        flaggedAt: times.flaggedAt,
        flaggedBy: "model",
        modelName: MODEL_NAME,
        modelVersion: MODEL_VERSION,
        score: item.score,
        decision: item.decision,
        thresholdReview: REVIEW,
        thresholdBlock: BLOCK,
        reasonCodes: item.reasonCodes,
        priority: item.queue.priority,
        status: item.queue.status,
        assignedAnalystId: item.queue.analystId,
        assignedAt: item.queue.analystId ? times.flaggedAt : null,
        slaDueAt: times.slaDueAt,
        disposition: item.queue.disposition,
        dispositionSource: item.queue.dispositionSource,
        analystId: item.queue.analystId,
        dispositionReasonCodes: item.queue.disposition ? ["RC_MANUAL_REFERRAL"] : null,
        decidedAt,
        finalLabel: item.queue.finalLabel,
        notes: item.queue.notes,
        updatedAt: decidedAt ?? times.flaggedAt,
      })
      .onConflictDoNothing();
  }

  // One global chain: insert the planned rows in (occurredAt,id) order and
  // hash exactly the payload the fraud service uses.
  let previousHash: string | null = null;
  for (const decision of planDecisions(ctx)) {
    const [existing] = await db
      .select({ entryHash: analystDecisions.entryHash })
      .from(analystDecisions)
      .where(eq(analystDecisions.id, decision.id))
      .limit(1);
    if (existing) {
      // Keep the chain continuous across re-seeds instead of forking it.
      previousHash = existing.entryHash;
      continue;
    }
    const chainEntry = { ...decision, prevHash: previousHash, requestId: null };
    const entryHash = hashDecisionEntry(chainEntry);
    await db.insert(analystDecisions).values({
      ...decision,
      occurredAt: decision.occurredAt,
      prevHash: previousHash,
      entryHash,
    });
    previousHash = entryHash;
  }
}
