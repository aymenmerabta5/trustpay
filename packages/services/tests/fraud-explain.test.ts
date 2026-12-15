import { describe, expect, it } from "bun:test";
import golden from "./fixtures/catboost-golden.json";
import { predictMargin, type CatBoostTree } from "../src/risk/fraud/catboost-runtime";
import { buildFraudFeatures } from "../src/risk/fraud/features";
import { FRAUD_MODEL_BUNDLE, FRAUD_THRESHOLDS } from "../src/risk/fraud/model";
import { assessFraud, scoreToDecision } from "../src/risk/fraud/policy";
import { explainModelMargin, explainTree } from "../src/risk/fraud-explain/contributions";
import { rankFraudReasons, toPersistedTopReasons } from "../src/risk/fraud-explain/reasons";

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

function names() {
  return {
    floatFeatureNames: layout.floatFeatureNames,
    catFeatureNames: layout.catFeatureNames,
  };
}

describe("model contributions", () => {
  it("reproduces the served margin and is exactly additive on golden rows", () => {
    for (const row of rows) {
      const floats = floatsFor(row.features);
      const cats = catsFor(row.features);
      const explanation = explainModelMargin(FRAUD_MODEL_BUNDLE.model, floats, cats, names());
      expect(explanation.margin).toBeCloseTo(
        predictMargin(FRAUD_MODEL_BUNDLE.model, floats, cats),
        10,
      );
      const total = explanation.contributions.reduce((sum, entry) => sum + entry.contribution, 0);
      expect(explanation.expectedMargin + total).toBeCloseTo(explanation.margin, 9);
      expect(Math.abs(explanation.additivityResidual)).toBeLessThan(1e-9);
      expect(explanation.pathTrees).toBe(0);
      expect(explanation.exactTrees).toBe(FRAUD_MODEL_BUNDLE.model.trees.length);
      for (const entry of explanation.contributions) {
        expect(Number.isFinite(entry.contribution)).toBe(true);
        expect(layout.featureOrder).toContain(entry.feature);
      }
    }
  });

  it("is deterministic and reports the largest contribution first", () => {
    const row = rows[0]!;
    const floats = floatsFor(row.features);
    const cats = catsFor(row.features);
    const first = explainModelMargin(FRAUD_MODEL_BUNDLE.model, floats, cats, names());
    const second = explainModelMargin(FRAUD_MODEL_BUNDLE.model, floats, cats, names());
    expect(second).toEqual(first);
    for (let index = 1; index < first.contributions.length; index += 1) {
      const previous = Math.abs(first.contributions[index - 1]!.contribution);
      const current = Math.abs(first.contributions[index]!.contribution);
      expect(previous).toBeGreaterThanOrEqual(current);
    }
  });

  it("matches hand-computed Shapley values on tiny oblivious trees", () => {
    // One split: leaf values 0/10, v({}) = 5, v({f}) = 10 -> phi = 5.
    const oneSplit: CatBoostTree = {
      depth: 1,
      splitBorder: [0],
      splitFeatureIndex: [0],
      splitXorMask: [0],
      leafValues: [0, 10],
    };
    expect([...explainTree(oneSplit, [1]).values()]).toEqual([5]);

    // Two independent splits: leaves 0,1,2,3; payment goes to leaf 1.
    // v({}) = 1.5, v({0}) = 2, v({1}) = 0.5, v({0,1}) = 1
    // phi_0 = 0.5, phi_1 = -1, and phi_0 + phi_1 = leaf - mean = -0.5.
    const twoSplits: CatBoostTree = {
      depth: 2,
      splitBorder: [1, 1],
      splitFeatureIndex: [0, 1],
      splitXorMask: [0, 0],
      leafValues: [0, 1, 2, 3],
    };
    const contributions = explainTree(twoSplits, [1, 0]);
    expect(contributions.get(0)).toBeCloseTo(0.5, 12);
    expect(contributions.get(1)).toBeCloseTo(-1, 12);
    expect((contributions.get(0) ?? 0) + (contributions.get(1) ?? 0)).toBeCloseTo(-0.5, 12);

    // Repeated split on the same feature stays a one-feature game.
    const repeated: CatBoostTree = {
      depth: 2,
      splitBorder: [0, 0],
      splitFeatureIndex: [0, 0],
      splitXorMask: [0, 0],
      leafValues: [0, 1, 2, 3],
    };
    const repeatedContributions = explainTree(repeated, [1, 1]);
    expect(repeatedContributions.size).toBe(1);
    expect(repeatedContributions.get(0)).toBeCloseTo(3 - 1.5, 12);
  });
});

describe("ranked top reasons", () => {
  const baseFeatures = buildFraudFeatures(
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

  it("returns three unique, ranked reasons and persists a compact shape", () => {
    const score = 0.34;
    const assessment = assessFraud({
      score,
      values: baseFeatures,
      policy: { thresholds: FRAUD_THRESHOLDS, modelVersion: "test" },
    });
    const ranking = rankFraudReasons({
      features: baseFeatures,
      reasonCodes: assessment.reasonCodes,
      score,
      thresholds: FRAUD_THRESHOLDS,
      modelDecision: assessment.modelDecision,
      ruleDecision: assessment.ruleDecision,
    });
    expect(ranking.topReasons).toHaveLength(3);
    expect(ranking.topReasons.map((reason) => reason.rank)).toEqual([1, 2, 3]);
    expect(new Set(ranking.topReasons.map((reason) => reason.code)).size).toBe(3);
    expect(ranking.modelContributions.length).toBeGreaterThan(0);
    const persisted = toPersistedTopReasons(ranking.topReasons);
    expect(persisted).toHaveLength(3);
    for (const entry of persisted) {
      expect(Object.keys(entry).sort()).toEqual(["code", "contribution", "label", "source"]);
    }
  });

  it("ranks a decision-changing hard rule above ordinary feature movement", () => {
    const score = 0.05;
    const assessment = assessFraud({
      score,
      values: {},
      policy: { thresholds: { review: 0.2, block: 0.6 }, modelVersion: "test" },
      context: { blacklisted: true },
    });
    const ranking = rankFraudReasons({
      features: baseFeatures,
      reasonCodes: assessment.reasonCodes,
      score,
      thresholds: { review: 0.2, block: 0.6 },
      modelDecision: scoreToDecision(score, { review: 0.2, block: 0.6 }),
      ruleDecision: assessment.ruleDecision,
    });
    expect(ranking.topReasons[0]?.code).toBe("RC_BLACKLIST_MATCH");
    expect(ranking.topReasons[0]?.contribution).toBeGreaterThan(0);
  });
});
