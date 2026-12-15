import { describe, expect, it } from "bun:test";
import {
  DEFAULT_DRIFT_THRESHOLDS,
  calibrationDrift,
  evaluateFeatureDrift,
  ksStatistic,
  psi,
  shouldPromoteChallenger,
  type DriftThresholds,
} from "../src/risk/monitoring/drift";

const uniform = (length: number, offset = 0): number[] =>
  Array.from({ length }, (_, index) => offset + index / length);

const baseline = uniform(500);
const shifted = baseline.map((value) => value + 0.5);

describe("psi", () => {
  it("is ~0 for identical distributions", () => {
    expect(psi(baseline, baseline)).toBeCloseTo(0, 12);
  });

  it("is order independent", () => {
    const reversed = [...baseline].reverse();
    expect(psi(reversed, shifted)).toBe(psi(baseline, shifted));
  });

  it("flags a known shifted distribution above the alert threshold", () => {
    expect(psi(baseline, shifted)).toBeGreaterThan(DEFAULT_DRIFT_THRESHOLDS.alert);
  });

  it("returns NaN for empty samples and stays finite for tiny samples", () => {
    expect(Number.isNaN(psi([], [1, 2]))).toBe(true);
    expect(Number.isNaN(psi([1, 2], []))).toBe(true);
    expect(Number.isNaN(psi([], []))).toBe(true);
    expect(Number.isFinite(psi([1], [2]))).toBe(true);
    expect(Number.isFinite(psi([1, 2, 3], [4]))).toBe(true);
  });

  it("honours the bin count", () => {
    expect(psi(baseline, shifted, 4)).not.toBe(psi(baseline, shifted, 10));
  });

  it("falls back to equal-width bins when a constant baseline cannot split the range", () => {
    expect(psi([5, 5, 5], [1, 1, 1])).toBeGreaterThan(0.25);
  });
});

describe("ksStatistic", () => {
  it("is 0 for identical samples", () => {
    expect(ksStatistic(baseline, baseline)).toBe(0);
  });

  it("is 1 for fully separated samples", () => {
    expect(ksStatistic([1, 2, 3], [4, 5, 6])).toBe(1);
  });

  it("is the maximum ECDF gap for overlapping samples", () => {
    expect(ksStatistic([0, 0, 0, 0], [0, 1, 1, 1])).toBeCloseTo(0.75, 12);
  });

  it("returns NaN for empty samples", () => {
    expect(Number.isNaN(ksStatistic([], [1]))).toBe(true);
    expect(Number.isNaN(ksStatistic([1], []))).toBe(true);
  });
});

describe("evaluateFeatureDrift", () => {
  it("reports stable features for identical distributions", () => {
    const reports = evaluateFeatureDrift(
      { amount: baseline },
      { amount: baseline },
      undefined,
      100,
    );
    expect(reports).toHaveLength(1);
    expect(reports[0]?.feature).toBe("amount");
    expect(reports[0]?.status).toBe("stable");
    expect(reports[0]?.expectedCount).toBe(500);
    expect(reports[0]?.actualCount).toBe(500);
  });

  it("reports alert for a shifted feature", () => {
    const reports = evaluateFeatureDrift({ amount: baseline }, { amount: shifted }, undefined, 100);
    expect(reports[0]?.status).toBe("alert");
    expect(reports[0]?.psi).toBeGreaterThan(DEFAULT_DRIFT_THRESHOLDS.alert);
  });

  it("returns insufficient_data below minSamples or for a missing side", () => {
    const reports = evaluateFeatureDrift(
      { amount: baseline.slice(0, 5), onlyBaseline: baseline },
      { amount: baseline.slice(0, 5) },
      undefined,
      30,
    );
    expect(reports.map((report) => report.feature)).toEqual(["amount", "onlyBaseline"]);
    expect(reports[0]?.status).toBe("insufficient_data");
    expect(reports[1]?.status).toBe("insufficient_data");
    expect(reports[1]?.actualCount).toBe(0);
  });

  it("uses KS thresholds when the PSI thresholds are wide", () => {
    const thresholds: DriftThresholds = { watch: 10, alert: 20, ksWatch: 0.01, ksAlert: 0.02 };
    const reports = evaluateFeatureDrift(
      { amount: [0, 0, 0, 0] },
      { amount: [1, 1, 1, 1] },
      thresholds,
      1,
    );
    expect(reports[0]?.status).toBe("alert");
  });

  it("uses custom PSI thresholds", () => {
    const strict: DriftThresholds = { watch: 0, alert: 0 };
    const reports = evaluateFeatureDrift({ amount: baseline }, { amount: baseline }, strict, 1);
    expect(reports[0]?.status).toBe("alert");
  });

  it("is deterministic", () => {
    const first = evaluateFeatureDrift({ amount: baseline }, { amount: shifted });
    const second = evaluateFeatureDrift({ amount: baseline }, { amount: shifted });
    expect(first).toEqual(second);
  });

  it("reports alert for a fully shifted constant feature with PSI-only thresholds", () => {
    const reports = evaluateFeatureDrift(
      { amount: [5, 5, 5] },
      { amount: [1, 1, 1] },
      { watch: 0.1, alert: 0.25 },
      1,
    );
    expect(reports[0]?.psi).toBeGreaterThan(0.25);
    expect(reports[0]?.status).toBe("alert");
  });

  it("rejects NaN, negative or inverted thresholds", () => {
    const invalid: DriftThresholds[] = [
      { watch: Number.NaN, alert: 0.25 },
      { watch: 0.1, alert: Number.POSITIVE_INFINITY },
      { watch: -0.1, alert: 0.25 },
      { watch: 0.3, alert: 0.2 },
      { watch: 0.1, alert: 0.25, ksWatch: Number.NaN },
      { watch: 0.1, alert: 0.25, ksAlert: -0.01 },
      { watch: 0.1, alert: 0.25, ksWatch: 0.2, ksAlert: 0.1 },
    ];
    for (const thresholds of invalid) {
      expect(() =>
        evaluateFeatureDrift({ amount: baseline }, { amount: shifted }, thresholds, 1),
      ).toThrow(RangeError);
    }
  });

  it("accepts the default thresholds and freezes them", () => {
    expect(() =>
      evaluateFeatureDrift({ amount: baseline }, { amount: shifted }, DEFAULT_DRIFT_THRESHOLDS),
    ).not.toThrow();
    expect(Object.isFrozen(DEFAULT_DRIFT_THRESHOLDS)).toBe(true);
    expect(() => Object.assign(DEFAULT_DRIFT_THRESHOLDS, { watch: 0.5 })).toThrow();
  });
});

describe("calibrationDrift", () => {
  const perfect = { predicted: [0.25, 0.25, 0.25, 0.25], actual: [1, 0, 0, 0] };

  it("reports zero ECE for perfectly calibrated bins", () => {
    const result = calibrationDrift(perfect, perfect);
    expect(result.expectedCalibrationError).toBeCloseTo(0, 12);
    expect(result.brier).toBeCloseTo(0.1875, 12);
    expect(result.status).toBe("stable");
  });

  it("reports the Brier score of the current sample", () => {
    const current = { predicted: [0, 1], actual: [0, 0] };
    const result = calibrationDrift(perfect, current);
    expect(result.brier).toBeCloseTo(0.5, 12);
    expect(result.expectedCalibrationError).toBeCloseTo(0.5, 12);
    expect(result.status).toBe("alert");
  });

  it("watches a moderate ECE increase and ignores improvements", () => {
    const mild = { predicted: [0.57, 0.57, 0.57, 0.57], actual: [0.5, 0.5, 0.5, 0.5] };
    expect(calibrationDrift(perfect, mild).status).toBe("watch");
    const degradedBaseline = { predicted: [0.9, 0.9], actual: [0, 0] };
    const better = { predicted: [0.25, 0.25, 0.25, 0.25], actual: [0, 0, 1, 0] };
    expect(calibrationDrift(degradedBaseline, better).status).toBe("stable");
  });

  it("returns insufficient_data for empty or mismatched samples", () => {
    const empty = calibrationDrift({ predicted: [], actual: [] }, perfect);
    expect(empty.status).toBe("insufficient_data");
    expect(Number.isNaN(empty.expectedCalibrationError)).toBe(true);
    expect(Number.isNaN(empty.brier)).toBe(true);
    const mismatched = calibrationDrift(perfect, { predicted: [0.5], actual: [0.5, 0.5] });
    expect(mismatched.status).toBe("insufficient_data");
  });

  it("returns insufficient_data for out-of-range or non-finite values instead of clamping", () => {
    const outOfRangePrediction = calibrationDrift(perfect, {
      predicted: [1.2, 0.2],
      actual: [0, 1],
    });
    expect(outOfRangePrediction.status).toBe("insufficient_data");
    expect(Number.isNaN(outOfRangePrediction.expectedCalibrationError)).toBe(true);
    expect(Number.isNaN(outOfRangePrediction.brier)).toBe(true);
    expect(calibrationDrift(perfect, { predicted: [0.2, 0.2], actual: [0, -0.1] }).status).toBe(
      "insufficient_data",
    );
    expect(calibrationDrift(perfect, { predicted: [Number.NaN, 0.2], actual: [0, 1] }).status).toBe(
      "insufficient_data",
    );
  });
});

describe("shouldPromoteChallenger", () => {
  const config = {
    championVersion: "fraud-v1",
    challengerVersion: "fraud-v2",
    shadowSampleRate: 0.1,
    minShadowSamples: 100,
  };

  it("blocks promotion below the shadow sample minimum", () => {
    const result = shouldPromoteChallenger({
      config,
      shadowSamples: 99,
      championMetric: 0.8,
      challengerMetric: 0.9,
      metric: "pr_auc",
    });
    expect(result.promote).toBe(false);
    expect(result.reason).toContain("insufficient shadow samples");
  });

  it("requires a strict improvement by default", () => {
    const tie = shouldPromoteChallenger({
      config,
      shadowSamples: 100,
      championMetric: 0.8,
      challengerMetric: 0.8,
      metric: "precision",
    });
    expect(tie.promote).toBe(false);
    const better = shouldPromoteChallenger({
      config,
      shadowSamples: 100,
      championMetric: 0.8,
      challengerMetric: 0.8001,
      metric: "precision",
    });
    expect(better.promote).toBe(true);
  });

  it("honours minDelta at the boundary", () => {
    const below = shouldPromoteChallenger({
      config,
      shadowSamples: 100,
      championMetric: 0.75,
      challengerMetric: 0.8125,
      metric: "recall",
      minDelta: 0.125,
    });
    expect(below.promote).toBe(false);
    const at = shouldPromoteChallenger({
      config,
      shadowSamples: 100,
      championMetric: 0.75,
      challengerMetric: 0.875,
      metric: "recall",
      minDelta: 0.125,
    });
    expect(at.promote).toBe(true);
  });

  it("treats every supported metric as higher-is-better", () => {
    for (const metric of ["pr_auc", "precision", "recall"] as const) {
      const result = shouldPromoteChallenger({
        config,
        shadowSamples: 100,
        championMetric: 0.9,
        challengerMetric: 0.8,
        metric,
      });
      expect(result.promote).toBe(false);
    }
  });

  it("rejects an invalid shadow sample rate", () => {
    const result = shouldPromoteChallenger({
      config: { ...config, shadowSampleRate: 0 },
      shadowSamples: 1000,
      championMetric: 0.8,
      challengerMetric: 0.9,
      metric: "pr_auc",
    });
    expect(result.promote).toBe(false);
    expect(result.reason).toContain("shadow sample rate");
  });

  it("promotes at the floating-point minDelta boundary", () => {
    const result = shouldPromoteChallenger({
      config,
      shadowSamples: 100,
      championMetric: 0.2,
      challengerMetric: 0.3,
      metric: "pr_auc",
      minDelta: 0.1,
    });
    expect(result.promote).toBe(true);
    expect(result.reason).toContain("minDelta");
  });

  it("fails closed on invalid config values", () => {
    const base = {
      config,
      shadowSamples: 1000,
      championMetric: 0.8,
      challengerMetric: 0.9,
      metric: "pr_auc" as const,
    };
    const invalidConfigs = [
      { ...config, shadowSampleRate: Number.NaN },
      { ...config, shadowSampleRate: 1.5 },
      { ...config, minShadowSamples: Number.NaN },
      { ...config, minShadowSamples: 0 },
      { ...config, minShadowSamples: 1.5 },
    ];
    for (const invalidConfig of invalidConfigs) {
      const result = shouldPromoteChallenger({ ...base, config: invalidConfig });
      expect(result.promote).toBe(false);
      expect(result.reason).toContain("invalid config");
    }
    for (const minDelta of [Number.NaN, -0.1, Number.POSITIVE_INFINITY]) {
      const result = shouldPromoteChallenger({ ...base, minDelta });
      expect(result.promote).toBe(false);
      expect(result.reason).toContain("invalid config");
    }
  });

  it("fails closed on metrics outside [0, 1]", () => {
    const invalidMetrics: Array<[number, number]> = [
      [Number.NaN, 0.9],
      [0.8, Number.POSITIVE_INFINITY],
      [-0.1, 0.9],
      [0.8, 1.5],
    ];
    for (const [championMetric, challengerMetric] of invalidMetrics) {
      const result = shouldPromoteChallenger({
        config,
        shadowSamples: 100,
        championMetric,
        challengerMetric,
        metric: "precision",
      });
      expect(result.promote).toBe(false);
      expect(result.reason).toContain("invalid config");
    }
  });
});
