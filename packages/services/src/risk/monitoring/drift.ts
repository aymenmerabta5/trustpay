// Pure drift-monitoring math for C1 fraud models.
//
// Everything here is deterministic and dependency-free: the same inputs always
// produce the same report, so snapshots from different runs are comparable.
//
// Binning
// -------
// PSI uses quantile bins derived from the baseline (expected) sample: the
// baseline is cut at its 1/bins .. (bins-1)/bins quantiles, duplicate edges are
// dropped, and a value falls in the bin whose upper edge is the first edge
// >= the value (right-closed bins). When the baseline is constant and leaves no
// usable quantile edges, the edges fall back to equal-width cuts over the
// combined baseline+current range. ECE uses fixed equal-width bins over [0, 1];
// a prediction of exactly 1 belongs to the last bin.
//
// Smoothing
// ---------
// PSI proportions are Laplace-smoothed, (count + 1) / (n + binCount), so an
// empty bin never divides by zero and a bin that is empty on one side still
// contributes a finite term.
//
// Thresholds
// ----------
// DEFAULT_DRIFT_THRESHOLDS is a configurable starting point, not policy:
// PSI watch 0.1 / alert 0.25 and KS watch 0.05 / alert 0.1. Callers pass their
// own DriftThresholds when the model's risk appetite differs.

export interface DriftThresholds {
  watch: number;
  alert: number;
  ksWatch?: number;
  ksAlert?: number;
}

export const DEFAULT_DRIFT_THRESHOLDS: DriftThresholds = Object.freeze({
  watch: 0.1,
  alert: 0.25,
  ksWatch: 0.05,
  ksAlert: 0.1,
});

export type DriftStatus = "stable" | "watch" | "alert" | "insufficient_data";

export interface FeatureDriftReport {
  feature: string;
  psi: number;
  ks: number;
  status: DriftStatus;
  expectedCount: number;
  actualCount: number;
}

const DEFAULT_BINS = 10;
const MAX_BINS = 100;
const DEFAULT_MIN_SAMPLES = 30;
const PROMOTION_EPSILON = 1e-9;

const DRIFT_SEVERITY: Record<DriftStatus, number> = {
  insufficient_data: -1,
  stable: 0,
  watch: 1,
  alert: 2,
};

function normalizeBins(bins: number | undefined): number {
  if (bins === undefined || !Number.isFinite(bins) || bins < 2) return DEFAULT_BINS;
  return Math.min(MAX_BINS, Math.floor(bins));
}

function allFinite(values: readonly number[]): boolean {
  for (const value of values) {
    if (!Number.isFinite(value)) return false;
  }
  return true;
}

function sortedUnique(values: readonly number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const unique: number[] = [];
  for (const value of sorted) {
    if (unique.length === 0 || unique[unique.length - 1] !== value) unique.push(value);
  }
  return unique;
}

/** Linear-interpolation quantile (the common type-7 definition). */
function quantile(sorted: readonly number[], q: number): number {
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const lowerValue = sorted[lower] as number;
  if (lower === upper) return lowerValue;
  const upperValue = sorted[upper] as number;
  return lowerValue + (upperValue - lowerValue) * (position - lower);
}

function buildBinEdges(
  expected: readonly number[],
  actual: readonly number[],
  binCount: number,
): number[] {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const value of [...expected, ...actual]) {
    if (value < min) min = value;
    if (value > max) max = value;
  }

  const sortedExpected = [...expected].sort((a, b) => a - b);
  const quantileEdges: number[] = [];
  for (let index = 1; index < binCount; index += 1) {
    quantileEdges.push(quantile(sortedExpected, index / binCount));
  }
  const edges = sortedUnique(quantileEdges);
  const baselineDistinct = sortedUnique(sortedExpected).length;
  const splitsRange = edges.some((edge) => edge > min && edge < max);
  if (baselineDistinct >= 2 && splitsRange) return edges;

  if (!(max > min)) return [];
  const width = (max - min) / binCount;
  const equalWidth: number[] = [];
  for (let index = 1; index < binCount; index += 1) equalWidth.push(min + width * index);
  return equalWidth;
}

/** Number of edges strictly below the value: right-closed bin assignment. */
function binIndex(value: number, edges: readonly number[]): number {
  let low = 0;
  let high = edges.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((edges[middle] as number) < value) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * Population Stability Index between a baseline and a current sample.
 *
 * Returns NaN when either sample is empty or contains a non-finite value.
 * `bins` defaults to 10; values below 2 or non-finite fall back to 10 and
 * values above 100 are capped at 100.
 */
export function psi(
  expected: readonly number[],
  actual: readonly number[],
  bins: number = DEFAULT_BINS,
): number {
  if (expected.length === 0 || actual.length === 0) return Number.NaN;
  if (!allFinite(expected) || !allFinite(actual)) return Number.NaN;
  const binCount = normalizeBins(bins);
  const edges = buildBinEdges(expected, actual, binCount);
  const binTotal = edges.length + 1;
  const expectedCounts = Array.from({ length: binTotal }, () => 0);
  const actualCounts = Array.from({ length: binTotal }, () => 0);
  for (const value of expected) expectedCounts[binIndex(value, edges)] += 1;
  for (const value of actual) actualCounts[binIndex(value, edges)] += 1;

  const expectedTotal = expected.length + binTotal;
  const actualTotal = actual.length + binTotal;
  let divergence = 0;
  for (let index = 0; index < binTotal; index += 1) {
    const expectedShare = (expectedCounts[index] + 1) / expectedTotal;
    const actualShare = (actualCounts[index] + 1) / actualTotal;
    divergence += (actualShare - expectedShare) * Math.log(actualShare / expectedShare);
  }
  return divergence;
}

/**
 * Two-sample Kolmogorov-Smirnov statistic: the maximum gap between the two
 * empirical CDFs. Returns 0 for identical samples, 1 for fully separated ones,
 * and NaN for an empty or non-finite sample.
 */
export function ksStatistic(expected: readonly number[], actual: readonly number[]): number {
  if (expected.length === 0 || actual.length === 0) return Number.NaN;
  if (!allFinite(expected) || !allFinite(actual)) return Number.NaN;
  const left = [...expected].sort((a, b) => a - b);
  const right = [...actual].sort((a, b) => a - b);
  let leftIndex = 0;
  let rightIndex = 0;
  let maximum = 0;
  while (leftIndex < left.length || rightIndex < right.length) {
    const value = Math.min(
      leftIndex < left.length ? (left[leftIndex] as number) : Number.POSITIVE_INFINITY,
      rightIndex < right.length ? (right[rightIndex] as number) : Number.POSITIVE_INFINITY,
    );
    while (leftIndex < left.length && (left[leftIndex] as number) <= value) leftIndex += 1;
    while (rightIndex < right.length && (right[rightIndex] as number) <= value) rightIndex += 1;
    maximum = Math.max(maximum, Math.abs(leftIndex / left.length - rightIndex / right.length));
  }
  return maximum;
}

function validateThresholds(thresholds: DriftThresholds): void {
  const isFiniteNonNegative = (value: number | undefined): boolean =>
    value !== undefined && Number.isFinite(value) && value >= 0;
  if (!isFiniteNonNegative(thresholds.watch) || !isFiniteNonNegative(thresholds.alert)) {
    throw new RangeError("drift thresholds watch and alert must be finite and >= 0");
  }
  if (thresholds.watch > thresholds.alert) {
    throw new RangeError("drift thresholds must satisfy watch <= alert");
  }
  if (!isFiniteNonNegative(thresholds.ksWatch ?? 0)) {
    throw new RangeError("drift threshold ksWatch must be finite and >= 0");
  }
  if (!isFiniteNonNegative(thresholds.ksAlert ?? 0)) {
    throw new RangeError("drift threshold ksAlert must be finite and >= 0");
  }
  if (
    thresholds.ksWatch !== undefined &&
    thresholds.ksAlert !== undefined &&
    thresholds.ksWatch > thresholds.ksAlert
  ) {
    throw new RangeError("drift thresholds must satisfy ksWatch <= ksAlert");
  }
}

function driftStatus(psiValue: number, ksValue: number, thresholds: DriftThresholds): DriftStatus {
  const psiStatus: DriftStatus =
    psiValue >= thresholds.alert ? "alert" : psiValue >= thresholds.watch ? "watch" : "stable";
  let ksStatus: DriftStatus = "stable";
  if (thresholds.ksAlert !== undefined && ksValue >= thresholds.ksAlert) ksStatus = "alert";
  else if (thresholds.ksWatch !== undefined && ksValue >= thresholds.ksWatch) ksStatus = "watch";
  return DRIFT_SEVERITY[psiStatus] >= DRIFT_SEVERITY[ksStatus] ? psiStatus : ksStatus;
}

/**
 * Drift report for every feature present on either side, sorted by name.
 *
 * A feature is "insufficient_data" when either sample is empty, smaller than
 * `minSamples` (default 30), or contains a non-finite value. Otherwise the
 * status is the worse of the PSI and KS assessments; KS thresholds only
 * participate when `ksWatch`/`ksAlert` are defined. Thresholds must be finite,
 * non-negative and ordered (`watch <= alert`, `ksWatch <= ksAlert`); anything
 * else throws a RangeError.
 */
export function evaluateFeatureDrift(
  baseline: Record<string, readonly number[]>,
  current: Record<string, readonly number[]>,
  thresholds: DriftThresholds = DEFAULT_DRIFT_THRESHOLDS,
  minSamples: number = DEFAULT_MIN_SAMPLES,
): FeatureDriftReport[] {
  validateThresholds(thresholds);
  const features = [...new Set([...Object.keys(baseline), ...Object.keys(current)])].sort();
  const effectiveMinSamples = Number.isFinite(minSamples)
    ? Math.max(0, Math.floor(minSamples))
    : DEFAULT_MIN_SAMPLES;
  return features.map((feature) => {
    const expected = baseline[feature] ?? [];
    const actual = current[feature] ?? [];
    const psiValue = psi(expected, actual);
    const ksValue = ksStatistic(expected, actual);
    const expectedCount = expected.length;
    const actualCount = actual.length;
    const status: DriftStatus =
      !Number.isFinite(psiValue) ||
      !Number.isFinite(ksValue) ||
      expectedCount < effectiveMinSamples ||
      actualCount < effectiveMinSamples
        ? "insufficient_data"
        : driftStatus(psiValue, ksValue, thresholds);
    return { feature, psi: psiValue, ks: ksValue, status, expectedCount, actualCount };
  });
}

interface CalibrationMetrics {
  expectedCalibrationError: number;
  brier: number;
}

function calibrationMetrics(
  predicted: readonly number[],
  actual: readonly number[],
  bins: number | undefined,
): CalibrationMetrics | null {
  if (predicted.length === 0 || predicted.length !== actual.length) return null;
  if (!allFinite(predicted) || !allFinite(actual)) return null;
  const binCount = normalizeBins(bins);
  const counts = Array.from({ length: binCount }, () => 0);
  const predictedSums = Array.from({ length: binCount }, () => 0);
  const actualSums = Array.from({ length: binCount }, () => 0);
  let squaredError = 0;
  for (let index = 0; index < predicted.length; index += 1) {
    const prediction = predicted[index] as number;
    const outcome = actual[index] as number;
    if (prediction < 0 || prediction > 1 || outcome < 0 || outcome > 1) return null;
    const bin = Math.min(binCount - 1, Math.floor(prediction * binCount));
    counts[bin] += 1;
    predictedSums[bin] += prediction;
    actualSums[bin] += outcome;
    squaredError += (prediction - outcome) ** 2;
  }
  let expectedCalibrationError = 0;
  for (let bin = 0; bin < binCount; bin += 1) {
    const count = counts[bin] as number;
    if (count === 0) continue;
    const meanPrediction = (predictedSums[bin] as number) / count;
    const meanOutcome = (actualSums[bin] as number) / count;
    expectedCalibrationError += (count / predicted.length) * Math.abs(meanPrediction - meanOutcome);
  }
  return { expectedCalibrationError, brier: squaredError / predicted.length };
}

/**
 * Calibration drift between a baseline and the current scored sample.
 *
 * `expectedCalibrationError` (equal-width probability bins) and `brier` (mean
 * squared error between predicted probability and observed outcome) describe
 * the *current* sample. `status` compares the current ECE with the baseline
 * ECE using the bounded-error defaults (ksWatch 0.05 / ksAlert 0.1): an
 * increase of at least `ksAlert` is "alert", at least `ksWatch` is "watch", and
 * anything else -- including an improvement -- is "stable". Empty, mismatched,
 * out-of-range or non-finite samples are "insufficient_data" with NaN metrics.
 */
export function calibrationDrift(
  baseline: { predicted: readonly number[]; actual: readonly number[] },
  current: { predicted: readonly number[]; actual: readonly number[] },
  bins: number = DEFAULT_BINS,
): { expectedCalibrationError: number; brier: number; status: DriftStatus } {
  const baselineMetrics = calibrationMetrics(baseline.predicted, baseline.actual, bins);
  const currentMetrics = calibrationMetrics(current.predicted, current.actual, bins);
  if (!baselineMetrics || !currentMetrics) {
    return {
      expectedCalibrationError: Number.NaN,
      brier: Number.NaN,
      status: "insufficient_data",
    };
  }
  const watch = DEFAULT_DRIFT_THRESHOLDS.ksWatch ?? 0.05;
  const alert = DEFAULT_DRIFT_THRESHOLDS.ksAlert ?? 0.1;
  const increase =
    currentMetrics.expectedCalibrationError - baselineMetrics.expectedCalibrationError;
  const status: DriftStatus = increase >= alert ? "alert" : increase >= watch ? "watch" : "stable";
  return {
    expectedCalibrationError: currentMetrics.expectedCalibrationError,
    brier: currentMetrics.brier,
    status,
  };
}

export interface ChampionChallengerConfig {
  championVersion: string;
  challengerVersion: string;
  shadowSampleRate: number;
  minShadowSamples: number;
}

/**
 * Average precision (the usual estimator of PR AUC) from labelled scores.
 *
 * Scores are ranked descending and tied scores are consumed as one group, so
 * the result does not depend on the arbitrary order of equal scores. AP is the
 * sum over groups of `recallGain * precision`; with no positive label there is
 * no positive evidence and the result is 0 (a promotion gate then fails
 * because it requires a strict improvement).
 */
export function averagePrecision(labels: readonly number[], scores: readonly number[]): number {
  if (labels.length !== scores.length) {
    throw new RangeError("averagePrecision requires one score per label");
  }
  if (labels.length === 0) return 0;
  const points: { label: number; score: number }[] = [];
  let positives = 0;
  for (let index = 0; index < labels.length; index += 1) {
    const label = labels[index] as number;
    const score = scores[index] as number;
    if (label !== 0 && label !== 1) {
      throw new RangeError("averagePrecision labels must be 0 or 1");
    }
    if (!Number.isFinite(score)) {
      throw new RangeError("averagePrecision scores must be finite");
    }
    positives += label;
    points.push({ label, score });
  }
  if (positives === 0) return 0;
  points.sort((a, b) => b.score - a.score);
  let truePositives = 0;
  let falsePositives = 0;
  let index = 0;
  let area = 0;
  while (index < points.length) {
    const score = points[index]!.score;
    let groupPositives = 0;
    while (index < points.length && points[index]!.score === score) {
      if (points[index]!.label === 1) groupPositives += 1;
      else falsePositives += 1;
      index += 1;
    }
    if (groupPositives === 0) continue;
    truePositives += groupPositives;
    const precision = truePositives / (truePositives + falsePositives);
    area += (groupPositives / positives) * precision;
  }
  return area;
}

function describeDelta(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(4)}`;
}

/**
 * Promotion gate for a shadow challenger.
 *
 * pr_auc, precision and recall are all higher-is-better, so the improvement is
 * `challengerMetric - championMetric`. Promotion requires at least
 * `minShadowSamples` shadow decisions, a valid shadow sample rate, distinct
 * versions, finite metrics within [0, 1], and a strictly positive improvement;
 * `minDelta` raises the bar to a minimum absolute gain (inclusive, with a small
 * floating-point tolerance). Invalid configuration fails closed with a reason
 * starting "invalid config".
 */
export function shouldPromoteChallenger(input: {
  config: ChampionChallengerConfig;
  shadowSamples: number;
  championMetric: number;
  challengerMetric: number;
  metric: "pr_auc" | "precision" | "recall";
  minDelta?: number;
}): { promote: boolean; reason: string } {
  const { config, shadowSamples, championMetric, challengerMetric, metric } = input;
  if (
    !Number.isFinite(config.shadowSampleRate) ||
    config.shadowSampleRate <= 0 ||
    config.shadowSampleRate > 1
  ) {
    return {
      promote: false,
      reason: `invalid config: shadow sample rate must be in (0, 1], got ${config.shadowSampleRate}`,
    };
  }
  if (!Number.isInteger(config.minShadowSamples) || config.minShadowSamples < 1) {
    return {
      promote: false,
      reason: `invalid config: minShadowSamples must be a finite integer >= 1, got ${config.minShadowSamples}`,
    };
  }
  const requestedDelta = input.minDelta;
  if (requestedDelta !== undefined && (!Number.isFinite(requestedDelta) || requestedDelta < 0)) {
    return {
      promote: false,
      reason: `invalid config: minDelta must be finite and >= 0, got ${requestedDelta}`,
    };
  }
  if (
    !Number.isFinite(championMetric) ||
    championMetric < 0 ||
    championMetric > 1 ||
    !Number.isFinite(challengerMetric) ||
    challengerMetric < 0 ||
    challengerMetric > 1
  ) {
    return {
      promote: false,
      reason: `invalid config: champion and challenger metrics must be finite and within [0, 1], got ${championMetric} and ${challengerMetric}`,
    };
  }
  if (config.championVersion === config.challengerVersion) {
    return { promote: false, reason: "champion and challenger versions are identical" };
  }
  if (!Number.isFinite(shadowSamples) || shadowSamples < config.minShadowSamples) {
    return {
      promote: false,
      reason: `insufficient shadow samples: ${shadowSamples} < ${config.minShadowSamples}`,
    };
  }

  const minDelta = requestedDelta ?? 0;
  const delta = challengerMetric - championMetric;
  const meetsThreshold =
    minDelta > 0 ? delta >= minDelta - PROMOTION_EPSILON : delta >= PROMOTION_EPSILON;
  if (!meetsThreshold) {
    return {
      promote: false,
      reason:
        minDelta > 0
          ? `${metric} improvement ${describeDelta(delta)} < minDelta ${describeDelta(minDelta)}`
          : `${metric} did not improve (${describeDelta(delta)})`,
    };
  }
  return {
    promote: true,
    reason:
      minDelta > 0
        ? `${metric} improvement ${describeDelta(delta)} >= minDelta ${describeDelta(minDelta)}`
        : `${metric} improved by ${describeDelta(delta)}`,
  };
}

// ---------------------------------------------------------------------------
// Prediction- and operations-layer drift.
//
// Feature drift (above) only describes the inputs. The score distribution is
// the model's behaviour without labels, and the review rate is the operational
// load the policy creates; both are monitored with the same PSI/KS machinery
// and the documented 0.1/0.25 bands.
// ---------------------------------------------------------------------------

export interface ScoreDriftReport {
  psi: number;
  ks: number;
  status: DriftStatus;
}

/**
 * Drift of the model score distribution between a baseline and a current
 * window. Uses PSI for the binned shift and KS as a localization-sensitive
 * effect size; "insufficient_data" below `minSamples` on either side.
 */
export function scoreDistributionDrift(
  baselineScores: readonly number[],
  currentScores: readonly number[],
  thresholds: DriftThresholds = DEFAULT_DRIFT_THRESHOLDS,
  minSamples: number = DEFAULT_MIN_SAMPLES,
): ScoreDriftReport {
  validateThresholds(thresholds);
  const psiValue = psi(baselineScores, currentScores);
  const ksValue = ksStatistic(baselineScores, currentScores);
  const required = Number.isFinite(minSamples)
    ? Math.max(0, Math.floor(minSamples))
    : DEFAULT_MIN_SAMPLES;
  const status: DriftStatus =
    baselineScores.length < required ||
    currentScores.length < required ||
    !Number.isFinite(psiValue) ||
    !Number.isFinite(ksValue)
      ? "insufficient_data"
      : driftStatus(psiValue, ksValue, thresholds);
  return { psi: psiValue, ks: ksValue, status };
}

export interface ReviewRateThresholds {
  /** Relative increase that triggers "watch". Defaults to 0.25. */
  watchRelative?: number;
  /** Relative increase that triggers "alert". Defaults to 0.5. */
  alertRelative?: number;
  /** Minimum observations per side before a verdict. Defaults to 30. */
  minAssessments?: number;
}

export const DEFAULT_REVIEW_RATE_THRESHOLDS: Required<ReviewRateThresholds> = Object.freeze({
  watchRelative: 0.25,
  alertRelative: 0.5,
  minAssessments: 30,
});

export interface ReviewRateSample {
  /** Assessments that were not approved (review, block or step-up). */
  reviewed: number;
  total: number;
}

export interface ReviewRateDriftReport {
  baselineRate: number;
  currentRate: number;
  /** Relative change; `Infinity` when the baseline is 0 and the current rate is positive. */
  relativeChange: number;
  delta: number;
  status: DriftStatus;
}

function validateRateSample(sample: ReviewRateSample, label: string): void {
  if (
    !Number.isFinite(sample.total) ||
    !Number.isFinite(sample.reviewed) ||
    sample.total < 0 ||
    sample.reviewed < 0 ||
    sample.reviewed > sample.total
  ) {
    throw new RangeError(`${label}: reviewed and total must be finite with 0 <= reviewed <= total`);
  }
}

/**
 * Drift of the share of payments sent to review/block. A rising review rate
 * is the cheapest operational signal that the policy or the traffic changed,
 * even before fraud labels mature.
 */
export function reviewRateDrift(
  baseline: ReviewRateSample,
  current: ReviewRateSample,
  thresholds: ReviewRateThresholds = DEFAULT_REVIEW_RATE_THRESHOLDS,
): ReviewRateDriftReport {
  validateRateSample(baseline, "baseline");
  validateRateSample(current, "current");
  const watch = thresholds.watchRelative ?? 0.25;
  const alert = thresholds.alertRelative ?? 0.5;
  const minAssessments = thresholds.minAssessments ?? 30;
  if (!Number.isFinite(watch) || !Number.isFinite(alert) || watch < 0 || alert < watch) {
    throw new RangeError("review-rate thresholds must be finite, >= 0 and ordered watch <= alert");
  }
  if (!Number.isFinite(minAssessments) || minAssessments < 0) {
    throw new RangeError("minAssessments must be a finite number >= 0");
  }
  const baselineRate = baseline.total === 0 ? 0 : baseline.reviewed / baseline.total;
  const currentRate = current.total === 0 ? 0 : current.reviewed / current.total;
  const delta = currentRate - baselineRate;
  const relativeChange =
    baselineRate === 0 ? (currentRate > 0 ? Number.POSITIVE_INFINITY : 0) : delta / baselineRate;
  // Relative rates are ratios of floats: 0.15/0.1 is 1.4999999999999998, so a
  // strict >= would miss the documented +50% boundary. Tolerate the epsilon.
  const boundaryEpsilon = 1e-9;
  const status: DriftStatus =
    baseline.total < minAssessments || current.total < minAssessments
      ? "insufficient_data"
      : relativeChange >= alert - boundaryEpsilon
        ? "alert"
        : relativeChange >= watch - boundaryEpsilon
          ? "watch"
          : "stable";
  return { baselineRate, currentRate, relativeChange, delta, status };
}

/**
 * Worst status across a set of signals. `insufficient_data` never masks a
 * real verdict; it is returned only when every signal lacks data.
 */
export function worstDriftStatus(statuses: readonly DriftStatus[]): DriftStatus {
  if (statuses.length === 0) return "stable";
  let worst: DriftStatus | null = null;
  for (const status of statuses) {
    if (status === "insufficient_data") continue;
    if (worst === null || DRIFT_SEVERITY[status] > DRIFT_SEVERITY[worst]) worst = status;
  }
  return worst ?? "insufficient_data";
}
