import { describe, expect, it } from "bun:test";

import {
  FRAUD_CALIBRATION,
  FRAUD_CALIBRATION_VERSION,
  calibrateFraudProbability,
  calibrateFraudScore,
  reweightFraudProbability,
} from "../src/risk/fraud/calibration";

describe("serving calibration artifact", () => {
  it("was fit on the validation split only", () => {
    expect(FRAUD_CALIBRATION.metadata.fitSplit).toBe("val");
    expect(FRAUD_CALIBRATION.metadata.testRowsUsedInFit).toBe(false);
    expect(FRAUD_CALIBRATION.metadata.fitRows).toBeGreaterThan(0);
    expect(FRAUD_CALIBRATION.metadata.fitInputsSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(["platt", "isotonic"]).toContain(FRAUD_CALIBRATION.metadata.selected);
    expect(FRAUD_CALIBRATION_VERSION).toContain(FRAUD_CALIBRATION.metadata.selected);
  });

  it("is monotone non-decreasing and clipped to [0, 1]", () => {
    let previous = -1;
    for (let step = 0; step <= 2000; step += 1) {
      const probability = calibrateFraudProbability(step / 2000);
      expect(probability).toBeGreaterThanOrEqual(0);
      expect(probability).toBeLessThanOrEqual(1);
      expect(probability).toBeGreaterThanOrEqual(previous);
      previous = probability;
    }
  });

  it("reproduces the fitted isotonic knots exactly", () => {
    if (FRAUD_CALIBRATION.metadata.selected !== "isotonic") return;
    const { x_thresholds: xs, y_thresholds: ys } = FRAUD_CALIBRATION.calibrators.isotonic;
    expect(xs.length).toBe(ys.length);
    for (let index = 0; index < xs.length; index += 1) {
      expect(calibrateFraudProbability(xs[index]!)).toBeCloseTo(ys[index]!, 10);
    }
    // Clipped outside the knot range, like sklearn's out_of_bounds="clip".
    expect(calibrateFraudProbability(0)).toBe(ys[0]!);
    expect(calibrateFraudProbability(1)).toBe(ys[ys.length - 1]!);
  });

  it("reproduces the fitted Platt sigmoid", () => {
    if (FRAUD_CALIBRATION.metadata.selected !== "platt") return;
    const { coef, intercept } = FRAUD_CALIBRATION.calibrators.platt;
    const score = 0.42;
    const logit = Math.log(score / (1 - score));
    const expected = 1 / (1 + Math.exp(-(coef * logit + intercept)));
    expect(calibrateFraudProbability(score)).toBeCloseTo(expected, 12);
  });

  it("reweights to production prevalence with the label-shift formula", () => {
    const { source, target, oddsWeight } = FRAUD_CALIBRATION.prevalence;
    expect(source).toBeGreaterThan(target);
    expect(oddsWeight).toBeCloseTo(source / (1 - source) / (target / (1 - target)), 12);
    const probability = 0.5;
    expect(reweightFraudProbability(probability)).toBeCloseTo(
      probability / (probability + oddsWeight * (1 - probability)),
      12,
    );
  });

  it("returns raw, calibrated and production probabilities together", () => {
    const result = calibrateFraudScore(0.42);
    expect(result.raw).toBe(0.42);
    expect(result.calibrated).toBe(calibrateFraudProbability(0.42));
    expect(result.production).toBe(reweightFraudProbability(result.calibrated));
    // Production prevalence is lower, so the corrected probability can only shrink.
    expect(result.production).toBeLessThanOrEqual(result.calibrated);
    expect(calibrateFraudScore(-1).raw).toBe(0);
    expect(calibrateFraudScore(Number.NaN).raw).toBe(0);
  });

  it("rejects invalid prevalences", () => {
    expect(() => reweightFraudProbability(0.5, 0, 0.003)).toThrow(/source prevalence/);
    expect(() => reweightFraudProbability(0.5, 0.01, 1)).toThrow(/target prevalence/);
  });

  it("keeps the published thresholds reconciled with the derived ones", () => {
    const { thresholds, reconciliation } = FRAUD_CALIBRATION;
    expect(thresholds.review).toBeLessThan(thresholds.block);
    expect(reconciliation.keptForServing).toEqual({
      review: thresholds.review,
      block: thresholds.block,
    });
    expect(reconciliation.why.length).toBeGreaterThanOrEqual(3);
    expect(reconciliation.why.join(" ")).toContain("capacity");
  });
});
