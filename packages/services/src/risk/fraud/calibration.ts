// Serving calibration for the TrustPay QR fraud detector.
//
// The CatBoost Logloss head is a probability, but not a calibrated one, and the
// simulated training data oversamples fraud (~0.95% instead of the assumed
// 0.30% production prevalence). This module applies the calibrator that was
// selected on the VALIDATION split (Platt vs isotonic, lowest validation log
// loss) and then reweights the calibrated probability to production
// prevalence with the label-shift correction of Saerens, Latinne and
// Decaestecker (Neural Computation 14(1), 2002):
//
//   p_target = p_source / (p_source + w * (1 - p_source))
//   w = (pi_source / (1 - pi_source)) / (pi_target / (1 - pi_target))
//
// The calibrator is monotone, so the raw-score decision thresholds are
// unchanged: only the probability used for expected loss and reporting moves.
//
// Pure module: no `server-only`, DB or network imports.

import artifact from "./artifacts/trustpay-fraud-calibration.json";

export interface PlattCalibratorParams {
  form: string;
  coef: number;
  intercept: number;
}

export interface IsotonicCalibratorParams {
  n_knots: number;
  x_thresholds: number[];
  y_thresholds: number[];
}

export interface FraudCalibrationArtifact {
  metadata: {
    name: string;
    generatedAt: string;
    model: string;
    modelSha256: string;
    sourceReport: string;
    fitSplit: string;
    fitRows: number;
    fitInputsSha256: string;
    testRowsUsedInFit: boolean;
    selectionCriterion: string;
    selected: "platt" | "isotonic";
    note: string;
  };
  calibrators: {
    platt: PlattCalibratorParams;
    isotonic: IsotonicCalibratorParams;
  };
  validationMetrics: Record<string, Record<string, number>>;
  prevalence: {
    source: number;
    target: number;
    oddsWeight: number;
    formula: string;
  };
  thresholds: {
    review: number;
    block: number;
    capacityReview: number | null;
    expectedCostReview: number | null;
    expectedCostBlock: number | null;
  };
  reconciliation: {
    published: { review: number; block: number };
    capacityReview: number | null;
    expectedCostBlockAtPrevalence: number | null;
    expectedCostReviewAtPrevalence: number | null;
    keptForServing: { review: number; block: number };
    why: string[];
  };
}

export const FRAUD_CALIBRATION = artifact as FraudCalibrationArtifact;

if (
  FRAUD_CALIBRATION.metadata.fitSplit !== "val" ||
  FRAUD_CALIBRATION.metadata.testRowsUsedInFit !== false
) {
  throw new Error("Fraud calibration must be fit on the validation split only");
}

export const FRAUD_CALIBRATION_VERSION = `${FRAUD_CALIBRATION.metadata.selected}@${FRAUD_CALIBRATION.metadata.modelSha256.slice(0, 12)}`;

const LOGIT_EPSILON = 1e-6;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), 1);
}

/** logit with the same epsilon clamp used when the calibrator was fit. */
export function calibrationLogit(probability: number): number {
  const p = Math.min(Math.max(probability, LOGIT_EPSILON), 1 - LOGIT_EPSILON);
  return Math.log(p / (1 - p));
}

function sigmoid(value: number): number {
  if (value >= 0) {
    const exp = Math.exp(-value);
    return 1 / (1 + exp);
  }
  const exp = Math.exp(value);
  return exp / (1 + exp);
}

/** Linear interpolation with clipping, matching sklearn's IsotonicRegression.predict. */
function interpolateIsotonic(x: number, xs: readonly number[], ys: readonly number[]): number {
  if (xs.length === 0 || xs.length !== ys.length) {
    throw new Error("Isotonic calibrator knots are inconsistent");
  }
  if (x <= xs[0]!) return ys[0]!;
  if (x >= xs[xs.length - 1]!) return ys[ys.length - 1]!;
  let low = 0;
  let high = xs.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (xs[middle]! <= x) low = middle;
    else high = middle;
  }
  const x0 = xs[low]!;
  const x1 = xs[high]!;
  const y0 = ys[low]!;
  const y1 = ys[high]!;
  if (x1 === x0) return y1;
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/** Apply the validation-selected calibrator to a raw model score. */
export function calibrateFraudProbability(rawScore: number): number {
  const score = clamp01(rawScore);
  if (FRAUD_CALIBRATION.metadata.selected === "isotonic") {
    const { x_thresholds: xs, y_thresholds: ys } = FRAUD_CALIBRATION.calibrators.isotonic;
    return clamp01(interpolateIsotonic(score, xs, ys));
  }
  const { coef, intercept } = FRAUD_CALIBRATION.calibrators.platt;
  return clamp01(sigmoid(coef * calibrationLogit(score) + intercept));
}

/**
 * Reweight a probability from the calibration-set prevalence to a target
 * prevalence (label shift). Defaults to the artifact's production prevalence.
 */
export function reweightFraudProbability(
  probability: number,
  sourcePrevalence = FRAUD_CALIBRATION.prevalence.source,
  targetPrevalence = FRAUD_CALIBRATION.prevalence.target,
): number {
  const p = clamp01(probability);
  if (!(sourcePrevalence > 0 && sourcePrevalence < 1)) {
    throw new Error("source prevalence must be between 0 and 1");
  }
  if (!(targetPrevalence > 0 && targetPrevalence < 1)) {
    throw new Error("target prevalence must be between 0 and 1");
  }
  const weight =
    sourcePrevalence / (1 - sourcePrevalence) / (targetPrevalence / (1 - targetPrevalence));
  return p / (p + weight * (1 - p));
}

export interface CalibratedFraudScore {
  /** Raw CatBoost probability (drives the threshold band). */
  raw: number;
  /** Validation-selected calibrator output (still at the simulated prevalence). */
  calibrated: number;
  /** Calibrated probability reweighted to production prevalence. */
  production: number;
}

/** One-stop calibration of a raw score for serving and persistence. */
export function calibrateFraudScore(rawScore: number): CalibratedFraudScore {
  const raw = clamp01(rawScore);
  const calibrated = calibrateFraudProbability(raw);
  return { raw, calibrated, production: reweightFraudProbability(calibrated) };
}
