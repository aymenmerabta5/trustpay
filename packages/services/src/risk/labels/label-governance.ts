// Pure label-governance rules for the C1 fraud label store.
//
// Follows tooling/data_collecting/data/docs/ANALYST_QUEUE.md §3 and §8:
//   - only `confirmed_fraud` (target 1) and `legitimate` (target 0) are
//     training labels; `escalated`, `pending`, `reopened` and `expired` are
//     censored (null), never negatives;
//   - only `analyst` and `imported_external` sources are training-eligible;
//     simulated dispositions and unknown source values are excluded and are
//     never counted as confirmed fraud;
//   - a label matures `maturityDays` after `decidedAt`; the boundary is
//     inclusive (`now >= decidedAt + maturityDays`);
//   - retraining defaults: 25 new confirmations, 30 days maximum model age.
//
// Timestamps are parsed with the shared `parseInstant`, so zone-less ISO
// strings are read as UTC instead of host-local time.
//
// No `server-only`, DB or network imports: this module is directly testable
// with `bun test`.

import { parseInstant as toInstant } from "../instant";

export type LabelDisposition =
  | "confirmed_fraud"
  | "legitimate"
  | "escalated"
  | "pending"
  | "reopened"
  | "expired";

export type LabelSource = "analyst" | "simulated" | "imported_external";

export interface LabelRecord {
  id: string;
  queueId: string;
  disposition: LabelDisposition;
  source: LabelSource;
  /** When the current disposition was set; null while the item is open. */
  decidedAt: Date | string | null;
  /**
   * Optional provenance timestamp. It does not move the maturity anchor:
   * eligibility is measured from `decidedAt` by contract.
   */
  confirmedAt?: Date | string | null;
  analystId?: string | null;
}

/** Stable reason codes returned by `isEligibleForTraining`. */
export type LabelEligibilityReason =
  | "eligible"
  | "missing_decided_at"
  | "censored"
  | "source_not_allowed"
  | "not_mature";

export interface LabelEligibility {
  eligible: boolean;
  reason: LabelEligibilityReason;
}

/** Stable reason codes returned by `retrainingTrigger`. */
export type RetrainingReason =
  | "drift_alert"
  | "confirmation_threshold"
  | "model_age"
  | "never_trained";

export interface RetrainingDecision {
  shouldRetrain: boolean;
  reasons: RetrainingReason[];
}

export interface LabelQualitySummary {
  /** Non-simulated confirmed_fraud labels. */
  confirmedFraud: number;
  /** Non-simulated legitimate labels. */
  legitimate: number;
  /** Non-simulated escalated labels (a third outcome, not a negative). */
  escalated: number;
  /** Non-simulated labels with no training target. */
  censored: number;
  /** Labels whose source is `simulated`; never counted above. */
  simulatedExcluded: number;
  /** Non-simulated labels with a training target (maturity not applied here). */
  eligible: number;
}

export const DEFAULT_MIN_CONFIRMATIONS = 25;
export const DEFAULT_MAX_MODEL_AGE_DAYS = 30;
/**
 * Default days a decided label waits before it may be trained on. The window
 * covers late chargebacks/disputes that would otherwise turn a fresh positive
 * into a premature negative; callers can shorten it for a fast retraining loop
 * but should justify it.
 */
export const DEFAULT_LABEL_MATURITY_DAYS = 7;

export const MS_PER_DAY = 86_400_000;

/**
 * Sources that may enter a training set: human analyst decisions and
 * reviewed external imports. `simulated` output - and any value outside the
 * declared `LabelSource` union, which can arrive through untyped rows - is
 * rejected at runtime.
 */
const TRAINING_SOURCES: ReadonlySet<string> = new Set(["analyst", "imported_external"]);

function parseInstant(value: Date | string, field: string): Date {
  try {
    return toInstant(value);
  } catch {
    throw new RangeError(`${field} is not a valid date`);
  }
}

function nonNegativeNumber(value: number, field: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${field} must be a finite, non-negative number`);
  }
  return value;
}

function nonNegativeInteger(value: number, field: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${field} must be a non-negative integer`);
  }
  return value;
}

/**
 * Training target for a disposition.
 *
 * Only `confirmed_fraud` -> 1 and `legitimate` -> 0. Every other disposition
 * (`escalated`, `pending`, `reopened`, `expired`) is censored: null, never 0.
 */
export function labelToTarget(disposition: LabelDisposition): 1 | 0 | null {
  if (disposition === "confirmed_fraud") return 1;
  if (disposition === "legitimate") return 0;
  return null;
}

/**
 * End of the maturity window (`decidedAt + maturityDays`), or null when the
 * label has no decision yet or has a censored disposition. Throws on an
 * invalid date or a negative/non-finite `maturityDays`.
 */
export function maturityWindowEnd(
  disposition: LabelDisposition,
  decidedAt: Date | string | null,
  maturityDays: number,
): Date | null {
  const days = nonNegativeNumber(maturityDays, "maturityDays");
  if (decidedAt === null) return null;
  const decided = parseInstant(decidedAt, "decidedAt");
  if (labelToTarget(disposition) === null) return null;
  const end = decided.getTime() + days * MS_PER_DAY;
  if (Number.isNaN(new Date(end).getTime())) {
    throw new RangeError("maturity window is outside the representable date range");
  }
  return new Date(end);
}

/**
 * Whether a label may enter a training set at `now`.
 *
 * Checks, in order: a `decidedAt` exists, the disposition has a target,
 * the source is allowed, and the maturity window has elapsed. Only
 * `analyst` and `imported_external` are training-eligible; `simulated`
 * labels and unknown source values are rejected. `requireAnalystSource`
 * narrows this further to `analyst` labels only. The maturity boundary is
 * inclusive: exactly at `decidedAt + maturityDays` is eligible.
 */
export function isEligibleForTraining(
  label: LabelRecord,
  options: { now: Date | string; maturityDays: number; requireAnalystSource?: boolean },
): LabelEligibility {
  const now = parseInstant(options.now, "now");
  const maturityDays = nonNegativeNumber(options.maturityDays, "maturityDays");
  if (label.decidedAt === null) {
    return { eligible: false, reason: "missing_decided_at" };
  }
  const end = maturityWindowEnd(label.disposition, label.decidedAt, maturityDays);
  if (end === null) return { eligible: false, reason: "censored" };
  if (!TRAINING_SOURCES.has(label.source)) {
    return { eligible: false, reason: "source_not_allowed" };
  }
  if (options.requireAnalystSource && label.source !== "analyst") {
    return { eligible: false, reason: "source_not_allowed" };
  }
  if (now.getTime() < end.getTime()) return { eligible: false, reason: "not_mature" };
  return { eligible: true, reason: "eligible" };
}

/**
 * Retraining decision. Fires on any of:
 *   - `driftAlert`                                -> "drift_alert"
 *   - `newConfirmations >= minConfirmations`      -> "confirmation_threshold"
 *   - model age strictly greater than `maxAgeDays` -> "model_age"
 *   - no previous training timestamp              -> "never_trained"
 *
 * Defaults: `minConfirmations` 25, `maxAgeDays` 30. The age boundary is
 * strict: exactly `maxAgeDays` old does not fire, one millisecond older does.
 */
export function retrainingTrigger(input: {
  driftAlert: boolean;
  newConfirmations: number;
  lastTrainedAt: Date | string | null;
  now: Date | string;
  minConfirmations?: number;
  maxAgeDays?: number;
}): RetrainingDecision {
  const now = parseInstant(input.now, "now");
  const minConfirmations = nonNegativeInteger(
    input.minConfirmations ?? DEFAULT_MIN_CONFIRMATIONS,
    "minConfirmations",
  );
  const maxAgeDays = nonNegativeNumber(
    input.maxAgeDays ?? DEFAULT_MAX_MODEL_AGE_DAYS,
    "maxAgeDays",
  );
  const newConfirmations = nonNegativeInteger(input.newConfirmations, "newConfirmations");

  const reasons: RetrainingReason[] = [];
  if (input.driftAlert) reasons.push("drift_alert");
  if (newConfirmations >= minConfirmations) reasons.push("confirmation_threshold");
  if (input.lastTrainedAt === null) {
    reasons.push("never_trained");
  } else {
    const lastTrained = parseInstant(input.lastTrainedAt, "lastTrainedAt");
    const ageDays = (now.getTime() - lastTrained.getTime()) / MS_PER_DAY;
    if (ageDays > maxAgeDays) reasons.push("model_age");
  }
  return { shouldRetrain: reasons.length > 0, reasons };
}

/**
 * Tally labels for quality reporting. Simulated labels are counted only in
 * `simulatedExcluded` (never as confirmed fraud, per ANALYST_QUEUE.md §8).
 * `censored` covers every null-target disposition, including `escalated`,
 * which is also broken out because it is a real analyst outcome. `eligible`
 * means "has a training target and is not simulated"; time-based maturity is
 * applied separately by `isEligibleForTraining`.
 */
export function labelQualitySummary(labels: readonly LabelRecord[]): LabelQualitySummary {
  const summary: LabelQualitySummary = {
    confirmedFraud: 0,
    legitimate: 0,
    escalated: 0,
    censored: 0,
    simulatedExcluded: 0,
    eligible: 0,
  };
  for (const label of labels) {
    if (label.source === "simulated") {
      summary.simulatedExcluded += 1;
      continue;
    }
    const target = labelToTarget(label.disposition);
    if (target === null) {
      summary.censored += 1;
      if (label.disposition === "escalated") summary.escalated += 1;
      continue;
    }
    if (target === 1) summary.confirmedFraud += 1;
    else summary.legitimate += 1;
    summary.eligible += 1;
  }
  return summary;
}
