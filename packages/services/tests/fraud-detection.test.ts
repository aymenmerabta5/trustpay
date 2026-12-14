import { describe, expect, it } from "bun:test";
import golden from "./fixtures/catboost-golden.json";
import { predictFraudProbability } from "../src/risk/fraud/catboost-runtime";
import { buildFraudFeatures } from "../src/risk/fraud/features";
import {
  FRAUD_MODEL_BUNDLE,
  FRAUD_THRESHOLDS,
  detectQrFraud,
  scoreFraudFeatures,
} from "../src/risk/fraud/model";
import { assessFraud, scoreToDecision } from "../src/risk/fraud/policy";

interface GoldenRow {
  isFraud: number;
  eventTime: string;
  features: Record<string, number | string>;
  expectedProbability: number;
  catboostPoolProbability: number;
}

const rows = golden as GoldenRow[];
const layout = FRAUD_MODEL_BUNDLE.pipeline;

function floatsFor(features: Record<string, number | string>): number[] {
  return layout.floatFeatureNames.map((name) => Number(features[name] ?? 0));
}

function catsFor(features: Record<string, number | string>): string[] {
  return layout.catFeatureNames.map((name) => String(features[name] ?? ""));
}

describe("CatBoost serving bundle", () => {
  it("reproduces CatBoost's own predictions on golden rows", () => {
    for (const row of rows) {
      const probability = predictFraudProbability(
        FRAUD_MODEL_BUNDLE.model,
        floatsFor(row.features),
        catsFor(row.features),
      );
      // Native CatBoost is the source of truth for serving...
      expect(probability).toBeCloseTo(row.catboostPoolProbability, 9);
      // ...and the served bundle must not drift from CatBoost's export either.
      expect(probability).toBeCloseTo(row.expectedProbability, 5);
      expect(scoreFraudFeatures(row.features)).toBeCloseTo(probability, 12);
    }
  });

  it("rebuilds the exact training feature vector from payment fields", () => {
    for (const row of rows) {
      const f = row.features;
      const features = buildFraudFeatures(
        {
          amountDzd: Number(f["amount_dzd"]),
          channel: String(f["channel"]),
          merchantSectorNaa: String(f["merchant_sector_naa"]),
          merchantWilaya: String(f["merchant_wilaya"]),
          scfRevenueAccount: String(f["scf_revenue_account"]),
          payerHomeWilaya: String(f["payer_home_wilaya"]),
          ipWilaya: String(f["ip_wilaya"]),
          deviceOs: String(f["device_os"]),
          deviceAgeDays: Number(f["device_age_days"]),
          failedPins1h: Number(f["failed_pins_1h"]),
          eventTime: row.eventTime,
          payerTxnCount1h: Number(f["payer_txn_count_1h"]),
          payerAmountSum1h: Number(f["payer_amount_sum_1h"]),
          deviceTxnCount1h: Number(f["device_txn_count_1h"]),
          merchantTxnCount1h: Number(f["merchant_txn_count_1h"]),
        },
        layout,
      );
      for (const name of layout.featureOrder) {
        const expected = f[name];
        const actual = features.values[name];
        if (typeof expected === "number") {
          expect(Number(actual)).toBeCloseTo(expected, 10);
        } else {
          expect(String(actual)).toBe(String(expected));
        }
      }
    }
  });
});

describe("three-way fraud policy", () => {
  const thresholds = { review: 0.2, block: 0.6 };

  it("maps the score onto approve / review / block at the two thresholds", () => {
    expect(scoreToDecision(0.199, thresholds)).toBe("approve");
    expect(scoreToDecision(0.2, thresholds)).toBe("review");
    expect(scoreToDecision(0.599, thresholds)).toBe("review");
    expect(scoreToDecision(0.6, thresholds)).toBe("block");
  });

  it("uses the trained thresholds in the published order", () => {
    expect(FRAUD_THRESHOLDS.review).toBeLessThan(FRAUD_THRESHOLDS.block);
  });

  it("the burst rule asks for review when the model itself is calm", () => {
    const assessment = assessFraud({
      score: 0.05,
      values: {
        amount_dzd: 900,
        device_age_days: 0,
        device_is_new: 1,
        payer_txn_count_1h: 7,
        device_txn_count_1h: 7,
        merchant_txn_count_1h: 3,
        velocity_max: 7,
      },
      policy: { thresholds, modelVersion: "test" },
    });
    expect(assessment.decision).toBe("review");
    expect(assessment.reasonCodes.map((r) => r.code)).toContain("RC_BURST_NEW_DEVICE");
    expect(assessment.explanations.join(" ")).toContain("candidate, not a confirmed fraud");
  });

  it("blocks a blacklisted actor even when the model is calm", () => {
    const assessment = assessFraud({
      score: 0.01,
      values: {},
      policy: { thresholds, modelVersion: "test" },
      context: { blacklisted: true },
    });
    expect(assessment.decision).toBe("block");
    expect(assessment.reasonCodes.map((r) => r.code)).toContain("RC_BLACKLIST_MATCH");
  });

  it("blocks the failed-PIN + new-device SIM-swap pattern", () => {
    const assessment = assessFraud({
      score: 0.1,
      values: { failed_pins_1h: 4, device_is_new: 1, device_age_days: 0 },
      policy: { thresholds, modelVersion: "test" },
    });
    expect(assessment.decision).toBe("block");
    expect(assessment.reasonCodes.map((r) => r.code)).toContain("RC_SIM_SWAP_PATTERN");
  });

  it("explains the score band for review and block", () => {
    const review = assessFraud({
      score: 0.3,
      values: {},
      policy: { thresholds, modelVersion: "test" },
    });
    expect(review.reasonCodes[0]?.detail).toContain("between the review threshold");
    const block = assessFraud({
      score: 0.9,
      values: {},
      policy: { thresholds, modelVersion: "test" },
    });
    expect(block.reasonCodes[0]?.detail).toContain("block threshold");
  });
});

describe("QR detector", () => {
  const base = {
    amountDzd: 2500,
    channel: "mobile",
    merchantSectorNaa: "G",
    merchantWilaya: "Alger",
    scfRevenueAccount: "700",
    payerHomeWilaya: "Alger",
    ipWilaya: "Alger",
    deviceOs: "android",
    deviceAgeDays: 400,
    failedPins1h: 0,
    eventTime: "2026-08-15T12:00:00+01:00",
    payerTxnCount1h: 1,
    payerAmountSum1h: 2500,
    deviceTxnCount1h: 1,
    merchantTxnCount1h: 3,
  };

  it("approves an ordinary payment", () => {
    const result = detectQrFraud(base);
    expect(result.decision).toBe("approve");
    expect(result.score).toBeLessThan(FRAUD_THRESHOLDS.review);
  });

  it("scores a burst of small payments from a new device as suspicious", () => {
    const result = detectQrFraud({
      ...base,
      amountDzd: 800,
      deviceAgeDays: 0,
      payerTxnCount1h: 8,
      payerAmountSum1h: 6400,
      deviceTxnCount1h: 8,
    });
    expect(result.decision).not.toBe("approve");
    expect(result.reasonCodes.map((r) => r.code)).toContain("RC_NEW_DEVICE");
  });
});
