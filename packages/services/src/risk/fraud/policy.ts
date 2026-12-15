// Decision policy for the TrustPay QR fraud detector.
//
// Combines the CatBoost fraud probability with transparent business rules:
//   - two thresholds turn the score into approve / review / block
//   - hard rules can only raise severity (never lower it)
//   - every non-approve decision carries analyst-facing reason codes
//
// Pure module: no `server-only`, DB or network imports.

import {
  DEFAULT_FRAUD_COST_MATRIX,
  decideFraudAction,
  decisionToAction,
  type FraudAction,
  type FraudAmountBand,
  type FraudChallengeIntent,
  type FraudCostDecision,
  type FraudCostMatrix,
} from "./cost-policy";

export type FraudDecisionValue = "approve" | "review" | "block";

export const FRAUD_DECISION_SEVERITY: Record<FraudDecisionValue, number> = Object.freeze({
  approve: 0,
  review: 1,
  block: 2,
});

export type FraudReasonSource = "model" | "rule" | "signal";

export interface FraudReasonCode {
  code: string;
  label: string;
  detail: string;
  source: FraudReasonSource;
}

export interface FraudThresholds {
  review: number;
  block: number;
}

export interface FraudPolicyConfig {
  thresholds: FraudThresholds;
  modelVersion: string;
  /**
   * Amount-aware cost matrix (DZD). Omit for the default matrix; pass `null`
   * to disable the expected-loss layer (e.g. non-DZD payments).
   */
  costMatrix?: FraudCostMatrix | null;
}

/**
 * Outcome of a pre-scoring validator (QR payload integrity, trust signals).
 * It can only raise severity: the detector treats it exactly like a hard rule.
 */
export interface FraudPreScoringContext {
  decision?: FraudDecisionValue;
  reasonCodes?: readonly FraudReasonCode[];
}

/**
 * Trust/reputation inputs for the decision. Aggregate only: the loader has
 * already resolved rows into rates and booleans, and no raw identifier enters
 * the policy.
 */
export interface FraudTrustContext {
  /** The payer has this counterparty in their trusted contacts list. */
  trustedBeneficiary?: boolean;
  beneficiarySeenBefore?: boolean;
  /** Confirmed-fraud payments / payments for this beneficiary, clamped [0,1]. */
  beneficiaryFraudRate?: number | null;
  merchantTrustTier?: "trusted" | "standard" | "watch" | "high_risk";
  merchantComplaintRate30d?: number | null;
  merchantTrusted?: boolean;
  /** The account's SIM changed inside the trust window. */
  simChangedRecently?: boolean;
  /** Device attestation/integrity failed (rooted, emulator, hooks). */
  deviceIntegrityFailed?: boolean;
  /** The device has a confirmed binding to this account. */
  deviceBound?: boolean;
}

export interface FraudRuleContext {
  /** Actor, counterparty or device is on the risk blacklist. */
  blacklisted?: boolean;
  /** Pre-scoring validator outcome, merged as a hard rule (severity only). */
  preScoring?: FraudPreScoringContext;
  /** Trust and reputation signals from real lookups (raise or relieve). */
  trust?: FraudTrustContext;
}

export interface FraudAssessment {
  decision: FraudDecisionValue;
  /** Internal action: approve / review / challenge / hold / block. */
  action: FraudAction;
  modelDecision: FraudDecisionValue;
  ruleDecision: FraudDecisionValue;
  score: number;
  /** Calibrated probability (validation-selected calibrator), when supplied. */
  calibratedScore: number | null;
  /** Calibrated probability reweighted to production prevalence, when supplied. */
  productionProbability: number | null;
  thresholds: FraudThresholds;
  /** Amount band and expected-loss breakdown (DZD payments only). */
  amountBand: FraudAmountBand | null;
  expectedLoss: FraudCostDecision | null;
  /** Explicit OTP / settlement-hold intent for a future enforcer; null otherwise. */
  challengeIntent: FraudChallengeIntent | null;
  reasonCodes: FraudReasonCode[];
  explanations: string[];
  modelVersion: string;
}

const VELOCITY_REASON_THRESHOLD = 5;
const MERCHANT_VELOCITY_THRESHOLD = 10;
const EXTREME_VELOCITY_THRESHOLD = 10;
const BURST_TXN_THRESHOLD = 5;
const BURST_MAX_AMOUNT_DZD = 5000;
const SIM_SWAP_FAILED_PINS = 3;
/** Short-window policy thresholds (minute burst, sustained day, shape). */
const BURST_1M_THRESHOLD = 3;
const FREQUENCY_SPIKE_RATIO = 3;
const SUSTAINED_24H_THRESHOLD = 30;
const AMOUNT_VELOCITY_RATIO = 5;
const BURST_GAP_MS = 60_000;
const SHARED_BENEFICIARY_THRESHOLD = 3;
/** Same 5% complaint rate the trust module uses for merchant reputation. */
const MERCHANT_COMPLAINT_RATE_THRESHOLD = 0.05;

export function validateThresholds(thresholds: FraudThresholds): FraudThresholds {
  const { review, block } = thresholds;
  const valid =
    Number.isFinite(review) &&
    Number.isFinite(block) &&
    review > 0 &&
    block > 0 &&
    review < 1 &&
    block < 1 &&
    review < block;
  if (!valid) {
    throw new Error("Fraud thresholds must satisfy 0 < review < block < 1");
  }
  return thresholds;
}

/** Two-threshold decision: score >= block -> block, >= review -> review. */
export function scoreToDecision(score: number, thresholds: FraudThresholds): FraudDecisionValue {
  if (score >= thresholds.block) return "block";
  if (score >= thresholds.review) return "review";
  return "approve";
}

export function maxDecision(a: FraudDecisionValue, b: FraudDecisionValue): FraudDecisionValue {
  if (!Object.hasOwn(FRAUD_DECISION_SEVERITY, a) || !Object.hasOwn(FRAUD_DECISION_SEVERITY, b)) {
    throw new Error("Unknown fraud decision");
  }
  return FRAUD_DECISION_SEVERITY[a] >= FRAUD_DECISION_SEVERITY[b] ? a : b;
}

function num(values: Readonly<Record<string, number | string>>, key: string): number {
  const value = values[key];
  return typeof value === "number" ? value : Number(value ?? 0);
}

function str(values: Readonly<Record<string, number | string>>, key: string): string {
  const value = values[key];
  return typeof value === "string" ? value : String(value ?? "");
}

function fmt(value: number, digits = 2): string {
  return value.toFixed(digits);
}

// A rule reason explains a decision with concrete counts, a signal reason only
// describes the feature shape, and the model reason states the score band.
const REASON_SOURCE_PRIORITY: Record<FraudReasonSource, number> = {
  model: 3,
  rule: 2,
  signal: 1,
};

function moreInformative(a: FraudReasonCode, b: FraudReasonCode): FraudReasonCode {
  const bySource = REASON_SOURCE_PRIORITY[a.source] - REASON_SOURCE_PRIORITY[b.source];
  if (bySource !== 0) return bySource > 0 ? a : b;
  return b.detail.length > a.detail.length ? b : a;
}

/**
 * One entry per reason code, keeping the first position and the most
 * informative detail. Rules and signals can describe the same pattern (e.g.
 * SIM-swap or velocity), and analysts must not see the same code twice.
 */
export function dedupeReasonCodes(reasons: readonly FraudReasonCode[]): FraudReasonCode[] {
  const byCode = new Map<string, FraudReasonCode>();
  for (const reason of reasons) {
    const existing = byCode.get(reason.code);
    byCode.set(reason.code, existing ? moreInformative(existing, reason) : reason);
  }
  return [...byCode.values()];
}

/** Codes the policy itself can emit; a pre-scoring validator must not impersonate them. */
const POLICY_OWNED_REASON_CODES: ReadonlySet<string> = new Set([
  // Model and cost-sensitive reasons.
  "RC_MODEL_HIGH_SCORE",
  "RC_STEP_UP_CHALLENGE",
  "RC_SETTLEMENT_HOLD",
  "RC_EXPECTED_LOSS_BLOCK",
  // Transparent rules.
  "RC_BLACKLIST_MATCH",
  "RC_SIM_SWAP_PATTERN",
  "RC_BURST_NEW_DEVICE",
  "RC_VELOCITY_1H",
  "RC_SHARED_ENTITY_NETWORK",
  "RC_VELOCITY_MULTI_WINDOW",
  // Descriptive signals.
  "RC_NEW_DEVICE",
  "RC_AMOUNT_ANOMALY",
  "RC_FAILED_PINS",
  "RC_IP_MISMATCH",
  "RC_GEO_MISMATCH",
  "RC_PHISHING_CHANNEL",
  "RC_MERCHANT_RISK",
]);
const REASON_CODE_PATTERN = /^RC_[A-Z0-9_]{1,60}$/;
const MAX_PRE_SCORING_REASONS = 32;

/**
 * Pre-scoring reasons cross a trust boundary: they are explained to analysts
 * and persisted, so validate their shape and refuse policy-owned codes.
 * Only "rule" and "signal" sources are allowed - a validator may not claim
 * to be the model.
 */
function validatePreScoringReasons(reasons: unknown): FraudReasonCode[] {
  if (reasons === undefined) return [];
  if (!Array.isArray(reasons)) throw new Error("Pre-scoring reasonCodes must be an array");
  if (reasons.length > MAX_PRE_SCORING_REASONS) {
    throw new Error("Too many pre-scoring reason codes");
  }
  return Array.from(reasons, (reason) => {
    if (!reason || typeof reason !== "object") throw new Error("Invalid pre-scoring reason code");
    const { code, label, detail, source } = reason as Partial<FraudReasonCode>;
    if (typeof code !== "string" || !REASON_CODE_PATTERN.test(code)) {
      throw new Error("Invalid pre-scoring reason code");
    }
    if (typeof label !== "string" || !label.trim() || label.length > 200) {
      throw new Error(`Invalid pre-scoring reason label for ${code}`);
    }
    if (typeof detail !== "string" || detail.length > 500) {
      throw new Error(`Invalid pre-scoring reason detail for ${code}`);
    }
    if (source !== "rule" && source !== "signal") {
      throw new Error(`Invalid pre-scoring reason source for ${code}`);
    }
    if (POLICY_OWNED_REASON_CODES.has(code)) {
      throw new Error(`Reserved pre-scoring reason code: ${code}`);
    }
    return { code, label, detail, source };
  });
}

/**
 * Transparent rules, evaluated on the same feature vector as the model.
 * They are intentionally few and explainable; the model does the ranking.
 */
export function evaluateFraudRules(
  values: Readonly<Record<string, number | string>>,
  context: FraudRuleContext = {},
): {
  decision: FraudDecisionValue;
  reasonCodes: FraudReasonCode[];
  preScoringReasonCodes: FraudReasonCode[];
} {
  const preScoring = context.preScoring;
  if (
    preScoring !== undefined &&
    (preScoring === null ||
      typeof preScoring !== "object" ||
      Array.isArray(preScoring) ||
      (Object.getPrototypeOf(preScoring) !== Object.prototype &&
        Object.getPrototypeOf(preScoring) !== null))
  ) {
    throw new Error("Invalid pre-scoring context");
  }
  const rawDecision = preScoring?.decision;
  if (
    rawDecision !== undefined &&
    (typeof rawDecision !== "string" || !Object.hasOwn(FRAUD_DECISION_SEVERITY, rawDecision))
  ) {
    throw new Error(`Unknown pre-scoring decision: ${String(rawDecision)}`);
  }
  const preScoringReasons = validatePreScoringReasons(preScoring?.reasonCodes);
  const reasons: FraudReasonCode[] = [];
  let decision: FraudDecisionValue = rawDecision ?? "approve";

  if (context.blacklisted) {
    decision = "block";
    reasons.push({
      code: "RC_BLACKLIST_MATCH",
      label: "Blacklisted actor",
      detail: "The payer, recipient or device is on the risk blacklist.",
      source: "rule",
    });
  }

  const failedPins = num(values, "failed_pins_1h");
  const deviceIsNew = num(values, "device_is_new") === 1;
  const payerCount = num(values, "payer_txn_count_1h");
  const amount = num(values, "amount_dzd");

  if (failedPins >= SIM_SWAP_FAILED_PINS && deviceIsNew) {
    decision = maxDecision(decision, "block");
    reasons.push({
      code: "RC_SIM_SWAP_PATTERN",
      label: "SIM-swap pattern",
      detail: `${failedPins} failed PIN(s) in the last hour on a device first seen today.`,
      source: "rule",
    });
  }

  if (deviceIsNew && payerCount >= BURST_TXN_THRESHOLD && amount < BURST_MAX_AMOUNT_DZD) {
    decision = maxDecision(decision, "review");
    reasons.push({
      code: "RC_BURST_NEW_DEVICE",
      label: "Small-payment burst on a new device",
      detail: `${payerCount} payments in the last hour from a new device, this one ${fmt(amount, 0)} DZD.`,
      source: "rule",
    });
  }

  if (payerCount >= EXTREME_VELOCITY_THRESHOLD) {
    decision = maxDecision(decision, "review");
    reasons.push({
      code: "RC_VELOCITY_1H",
      label: "High payment velocity",
      detail: `${payerCount} payments by this payer in the last hour.`,
      source: "rule",
    });
  }

  // Cross-entity velocity: one device shared by several payers inside the
  // window is the mule cash-in shape. Two payers can be a family device; three
  // is a network.
  const sharedDevicePayers = num(values, "velocity_shared_device_payers");
  if (sharedDevicePayers >= 3) {
    decision = maxDecision(decision, "review");
    reasons.push({
      code: "RC_SHARED_ENTITY_NETWORK",
      label: "Shared device network",
      detail: `${sharedDevicePayers} distinct payers used this device in the last hour.`,
      source: "rule",
    });
  }

  // Short-window burst: many payments in one minute is a scripted cash-out
  // shape even when the hourly count is still unremarkable.
  const payerCount1m = num(values, "payer_txn_count_1m");
  const payerCount24h = num(values, "payer_txn_count_24h");
  if (payerCount1m >= BURST_1M_THRESHOLD) {
    decision = maxDecision(decision, "review");
    reasons.push({
      code: "RC_BURST_1M",
      label: "One-minute burst",
      detail: `${payerCount1m} payments by this payer in the last minute.`,
      source: "rule",
    });
  }

  // Sudden frequency change: the last minute extrapolates to more than three
  // times the payer's own hourly rate. A steady payer never trips this.
  if (
    payerCount1m >= BURST_1M_THRESHOLD &&
    payerCount >= 1 &&
    payerCount1m * 12 >= payerCount * FREQUENCY_SPIKE_RATIO
  ) {
    decision = maxDecision(decision, "review");
    reasons.push({
      code: "RC_FREQUENCY_SPIKE",
      label: "Sudden payment frequency change",
      detail: `${payerCount1m} payments in the last minute vs ${payerCount} in the last hour.`,
      source: "rule",
    });
  }

  if (payerCount24h >= SUSTAINED_24H_THRESHOLD) {
    decision = maxDecision(decision, "review");
    reasons.push({
      code: "RC_VELOCITY_MULTI_WINDOW",
      label: "Sustained daily velocity",
      detail: `${payerCount24h} payments by this payer in the last 24 hours.`,
      source: "rule",
    });
  }

  // Average amount: a payment far above the payer's own recent average is an
  // amount anomaly the channel-level z-score cannot see.
  const averageAmount = num(values, "payer_avg_amount_1h");
  if (payerCount >= 2 && averageAmount > 0 && amount >= averageAmount * AMOUNT_VELOCITY_RATIO) {
    decision = maxDecision(decision, "review");
    reasons.push({
      code: "RC_AMOUNT_VELOCITY",
      label: "Amount far above recent average",
      detail: `${fmt(amount, 0)} DZD is at least ${AMOUNT_VELOCITY_RATIO}x this payer's ${fmt(averageAmount, 0)} DZD hourly average.`,
      source: "rule",
    });
  }

  // Burst shape: five or more payments with a median gap under a minute is a
  // machine cadence, not a human one.
  const burstCount = num(values, "burst_count");
  const burstMedianGap = num(values, "burst_median_gap_ms");
  if (burstCount >= BURST_TXN_THRESHOLD && burstMedianGap > 0 && burstMedianGap < BURST_GAP_MS) {
    decision = maxDecision(decision, "review");
    reasons.push({
      code: "RC_BURST_SHAPE",
      label: "Machine-paced burst",
      detail: `${burstCount} payments with a median gap of ${Math.round(burstMedianGap / 1000)}s.`,
      source: "rule",
    });
  }

  // Shared beneficiary: a recipient paid by several distinct payers in the
  // link window is a mule account shape.
  const beneficiaryPayers = num(values, "beneficiary_distinct_payers");
  if (beneficiaryPayers >= SHARED_BENEFICIARY_THRESHOLD) {
    decision = maxDecision(decision, "review");
    reasons.push({
      code: "RC_SHARED_BENEFICIARY",
      label: "Shared beneficiary",
      detail: `${beneficiaryPayers} distinct payers sent to this beneficiary in the link window.`,
      source: "rule",
    });
  }

  // Trust raises: reputation problems must count even when every other signal
  // (including a pre-scoring validator) approved.
  const trust = context.trust;
  if (trust) {
    if (
      trust.merchantTrustTier === "high_risk" ||
      (typeof trust.merchantComplaintRate30d === "number" &&
        trust.merchantComplaintRate30d >= MERCHANT_COMPLAINT_RATE_THRESHOLD)
    ) {
      decision = maxDecision(decision, "review");
      reasons.push({
        code: "RC_MERCHANT_REPUTATION",
        label: "Merchant reputation risk",
        detail: "This merchant has a poor recent complaint record.",
        source: "signal",
      });
    }
    if (typeof trust.beneficiaryFraudRate === "number" && trust.beneficiaryFraudRate >= 0.2) {
      decision = maxDecision(decision, "review");
      reasons.push({
        code: "RC_BENEFICIARY_FRAUD_HISTORY",
        label: "Beneficiary fraud history",
        detail: `${Math.round(trust.beneficiaryFraudRate * 100)}% of this beneficiary's payments were confirmed fraud.`,
        source: "signal",
      });
    }
    if (trust.simChangedRecently === true && deviceIsNew) {
      decision = maxDecision(decision, "review");
      reasons.push({
        code: "RC_SIM_CHANGED_NEW_DEVICE",
        label: "SIM change on a new device",
        detail: "The SIM changed recently and this device was first seen today.",
        source: "signal",
      });
    }
    if (trust.deviceIntegrityFailed === true) {
      decision = maxDecision(decision, "review");
      reasons.push({
        code: "RC_DEVICE_INTEGRITY",
        label: "Device integrity failure",
        detail: "The device did not pass its security checks.",
        source: "signal",
      });
    }
  }

  // Pre-scoring reasons come last so a real rule/signal keeps its position and
  // detail when the codes collide; the caller filters them on collision.
  reasons.push(...preScoringReasons);
  return { decision, reasonCodes: reasons, preScoringReasonCodes: preScoringReasons };
}

/** Signal-based reason codes (descriptive, derived from the feature vector). */
export function describeFraudSignals(
  values: Readonly<Record<string, number | string>>,
): FraudReasonCode[] {
  const reasons: FraudReasonCode[] = [];
  const push = (
    code: string,
    label: string,
    detail: string,
    source: FraudReasonSource = "signal",
  ) => reasons.push({ code, label, detail, source });

  const deviceAge = num(values, "device_age_days");
  if (num(values, "device_is_new") === 1) {
    push(
      "RC_NEW_DEVICE",
      "New device",
      `Device first seen ${fmt(deviceAge, 1)} day(s) ago (under the 7-day trust window).`,
    );
  }

  const velocityMax = num(values, "velocity_max");
  if (velocityMax >= VELOCITY_REASON_THRESHOLD) {
    push(
      "RC_VELOCITY_1H",
      "Payment burst",
      `Last hour: ${num(values, "payer_txn_count_1h")} payer / ${num(values, "device_txn_count_1h")} device / ${num(values, "merchant_txn_count_1h")} merchant payments.`,
    );
  }

  // Multi-window velocity is a policy input only: it is persisted with the
  // assessment but never enters the 48-feature CatBoost vector.
  const payer7d = num(values, "payer_txn_count_7d");
  const device7d = num(values, "device_txn_count_7d");
  const sharedDevicePayers = num(values, "velocity_shared_device_payers");
  if (payer7d >= 50 || device7d >= 50 || sharedDevicePayers >= 2) {
    push(
      "RC_VELOCITY_MULTI_WINDOW",
      "Sustained velocity",
      `7d: ${payer7d} payer / ${device7d} device payments; ${sharedDevicePayers} payer(s) shared the device in the last hour.`,
    );
  }

  const amountZ = num(values, "amount_channel_z");
  if (Math.abs(amountZ) >= 3) {
    push(
      "RC_AMOUNT_ANOMALY",
      "Unusual amount",
      `Amount is ${fmt(amountZ, 1)} standard deviations from the usual ${str(values, "channel")} payment.`,
    );
  }

  const failedPins = num(values, "failed_pins_1h");
  if (failedPins > 0) {
    push(
      "RC_FAILED_PINS",
      "Failed PIN attempts",
      `${failedPins} failed PIN attempt(s) in the last hour.`,
    );
  }

  if (num(values, "ip_mismatch") === 1) {
    push(
      "RC_IP_MISMATCH",
      "IP location mismatch",
      `Connection from ${str(values, "ip_wilaya")} but the payer usually pays from ${str(values, "payer_home_wilaya")}.`,
    );
  }

  if (num(values, "geo_mismatch") === 1) {
    push(
      "RC_GEO_MISMATCH",
      "Merchant location mismatch",
      `Connection from ${str(values, "ip_wilaya")} while the merchant is in ${str(values, "merchant_wilaya")}.`,
    );
  }

  if (failedPins > 0 && num(values, "device_is_new") === 1) {
    push(
      "RC_SIM_SWAP_PATTERN",
      "Possible SIM swap",
      "Failed PINs plus a brand-new device is the classic SIM-swap shape.",
    );
  }

  if (
    str(values, "channel") === "internet" &&
    (num(values, "device_is_new") === 1 || amountZ >= 2)
  ) {
    push(
      "RC_PHISHING_CHANNEL",
      "Phishing-prone channel",
      "Internet payment combined with a new device or an above-usual amount.",
    );
  }

  if (
    num(values, "merchant_txn_count_1h") >= MERCHANT_VELOCITY_THRESHOLD &&
    (num(values, "device_is_new") === 1 || failedPins > 0)
  ) {
    push(
      "RC_MERCHANT_RISK",
      "Merchant risk",
      `${num(values, "merchant_txn_count_1h")} payments at this merchant in the last hour combined with other risk signals.`,
    );
  }

  return reasons;
}

export interface AssessFraudInput {
  score: number;
  values: Readonly<Record<string, number | string>>;
  policy: FraudPolicyConfig;
  context?: FraudRuleContext;
  /**
   * Probability used by the expected-loss layer. Omit to use `score`; pass the
   * calibrated, prevalence-corrected probability to keep the threshold band on
   * the raw score while the DZD costs use production odds.
   */
  costProbability?: number;
  /** Calibrated probability, surfaced and persisted for audit. */
  calibratedScore?: number;
  /** Calibrated probability reweighted to production prevalence. */
  productionProbability?: number;
}

/** Full assessment: score -> amount band -> cost matrix -> rules -> explained action. */
export function assessFraud(input: AssessFraudInput): FraudAssessment {
  const baseThresholds = validateThresholds(input.policy.thresholds);
  if (!Number.isFinite(input.score)) {
    throw new Error("Fraud score must be a finite number");
  }
  const score = Math.min(Math.max(input.score, 0), 1);
  for (const [name, value] of [
    ["costProbability", input.costProbability],
    ["calibratedScore", input.calibratedScore],
    ["productionProbability", input.productionProbability],
  ] as const) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > 1)) {
      throw new Error(`Fraud ${name} must be a probability in [0, 1]`);
    }
  }
  const rules = evaluateFraudRules(input.values, input.context);
  const amountDzd = num(input.values, "amount_dzd");
  const matrix =
    input.policy.costMatrix === null
      ? null
      : (input.policy.costMatrix ?? DEFAULT_FRAUD_COST_MATRIX);
  const costDecision =
    matrix && amountDzd > 0
      ? decideFraudAction({
          probability: score,
          costProbability: input.costProbability,
          amountDzd,
          baseThresholds,
          matrix,
          ruleDecision: rules.decision,
        })
      : null;
  const thresholds = costDecision?.thresholds ?? baseThresholds;
  const modelDecision = scoreToDecision(score, thresholds);
  const thresholdDecision = maxDecision(modelDecision, rules.decision);
  let decision = costDecision?.decision ?? thresholdDecision;
  let action = costDecision?.action ?? decisionToAction(thresholdDecision);

  // Trust relief: a genuinely trusted relationship may remove a *step-up*
  // that only the cost table asked for. It can never lower a model or rule
  // review, and a reputation problem (already folded into the rules above)
  // disables relief entirely.
  const trust = input.context?.trust;
  const trustReputationRisk =
    trust !== undefined &&
    (trust.merchantTrustTier === "high_risk" ||
      (typeof trust.merchantComplaintRate30d === "number" &&
        trust.merchantComplaintRate30d >= MERCHANT_COMPLAINT_RATE_THRESHOLD) ||
      (typeof trust.beneficiaryFraudRate === "number" && trust.beneficiaryFraudRate >= 0.2) ||
      trust.deviceIntegrityFailed === true);
  const trustedRelationship = trust?.trustedBeneficiary === true || trust?.merchantTrusted === true;
  let trustReliefApplied = false;
  if (
    trustedRelationship &&
    !trustReputationRisk &&
    modelDecision === "approve" &&
    rules.decision === "approve" &&
    action === "challenge"
  ) {
    action = "approve";
    decision = "approve";
    trustReliefApplied = true;
  }

  // Assemble every reason once, then dedupe: pre-scoring reasons are already
  // validated, and model/cost reasons must not bypass the dedupe either.
  const modelReasons: FraudReasonCode[] = [];
  if (modelDecision !== "approve") {
    const band =
      modelDecision === "block"
        ? `at or above the block threshold ${thresholds.block.toFixed(3)}`
        : `between the review threshold ${thresholds.review.toFixed(3)} and the block threshold ${thresholds.block.toFixed(3)}`;
    modelReasons.push({
      code: "RC_MODEL_HIGH_SCORE",
      label: modelDecision === "block" ? "High fraud score" : "Elevated fraud score",
      detail: `Model score ${score.toFixed(3)} is ${band}.`,
      source: "model",
    });
  }

  const costReasons: FraudReasonCode[] = [];
  if (trustReliefApplied) {
    costReasons.push({
      code: "RC_TRUSTED_BENEFICIARY",
      label: "Trusted counterparty",
      detail:
        "Step-up waived: the beneficiary/merchant is trusted and neither the model nor a rule raised risk.",
      source: "signal",
    });
  } else if (costDecision?.action === "challenge") {
    costReasons.push({
      code: "RC_STEP_UP_CHALLENGE",
      label: "Step-up challenge",
      detail: `Expected fraud loss ${fmt(costDecision.expectedFraudLossDzd, 0)} DZD on a ${fmt(costDecision.amountDzd, 0)} DZD payment; OTP/biometric challenge costs less than a block (${fmt(costDecision.friction.challenge, 0)} DZD friction).`,
      source: "rule",
    });
  } else if (costDecision?.action === "hold") {
    costReasons.push({
      code: "RC_SETTLEMENT_HOLD",
      label: "Settlement hold",
      detail: `Expected fraud loss ${fmt(costDecision.expectedFraudLossDzd, 0)} DZD on a ${fmt(costDecision.amountDzd, 0)} DZD payment; settlement is held for confirmation instead of an irreversible block.`,
      source: "rule",
    });
  } else if (costDecision?.action === "block" && modelDecision !== "block") {
    costReasons.push({
      code: "RC_EXPECTED_LOSS_BLOCK",
      label: "Cost-sensitive block",
      detail: `Expected fraud loss ${fmt(costDecision.expectedFraudLossDzd, 0)} DZD outweighs the block cost ${fmt(costDecision.costs.block, 0)} DZD.`,
      source: "rule",
    });
  }

  // Validator reasons are advisory: a code already explained by the model,
  // a rule or a signal is dropped so a validator can never overwrite a real
  // detail (or the model's own reason).
  const validatorReasons = new Set(rules.preScoringReasonCodes);
  const policyReasons = [
    ...modelReasons,
    ...describeFraudSignals(input.values),
    ...rules.reasonCodes.filter((reason) => !validatorReasons.has(reason)),
  ];
  const explainedCodes = new Set(policyReasons.map((reason) => reason.code));
  const reasonCodes = dedupeReasonCodes([
    ...policyReasons,
    ...rules.preScoringReasonCodes.filter((reason) => !explainedCodes.has(reason.code)),
    ...costReasons,
  ]);

  const explanations = reasonCodes.map((reason) => `${reason.label}: ${reason.detail}`);
  explanations.push(
    decision === "approve"
      ? `Model score ${score.toFixed(3)} is below the review threshold ${thresholds.review.toFixed(3)}; payment approved.`
      : decision === "review"
        ? "Sent to the analyst queue: a review flag is a candidate, not a confirmed fraud."
        : "Payment blocked; the queue keeps it for post-hoc analyst review.",
  );
  if (costDecision) {
    explanations.push(
      `Expected loss for ${costDecision.action}: ${fmt(costDecision.chosenCostDzd, 0)} DZD (approve ${fmt(costDecision.costs.approve, 0)}, challenge ${fmt(costDecision.costs.challenge, 0)}, hold ${fmt(costDecision.costs.hold, 0)}, review ${fmt(costDecision.costs.review, 0)}, block ${fmt(costDecision.costs.block, 0)}); amount band ${costDecision.amountBand}.`,
    );
  }

  return {
    decision,
    action,
    modelDecision,
    ruleDecision: rules.decision,
    score,
    calibratedScore: input.calibratedScore ?? null,
    productionProbability: input.productionProbability ?? null,
    thresholds,
    amountBand: costDecision?.amountBand ?? null,
    expectedLoss: costDecision,
    challengeIntent: trustReliefApplied ? null : (costDecision?.challengeIntent ?? null),
    reasonCodes,
    explanations,
    modelVersion: input.policy.modelVersion,
  };
}
