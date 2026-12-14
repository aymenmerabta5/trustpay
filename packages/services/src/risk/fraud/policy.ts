// Decision policy for the TrustPay QR fraud detector.
//
// Combines the CatBoost fraud probability with transparent business rules:
//   - two thresholds turn the score into approve / review / block
//   - hard rules can only raise severity (never lower it)
//   - every non-approve decision carries analyst-facing reason codes
//
// Pure module: no `server-only`, DB or network imports.

export type FraudDecisionValue = "approve" | "review" | "block";

export const FRAUD_DECISION_SEVERITY: Record<FraudDecisionValue, number> = {
  approve: 0,
  review: 1,
  block: 2,
};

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
}

export interface FraudRuleContext {
  /** Actor, counterparty or device is on the risk blacklist. */
  blacklisted?: boolean;
}

export interface FraudAssessment {
  decision: FraudDecisionValue;
  modelDecision: FraudDecisionValue;
  ruleDecision: FraudDecisionValue;
  score: number;
  thresholds: FraudThresholds;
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

/**
 * Transparent rules, evaluated on the same feature vector as the model.
 * They are intentionally few and explainable; the model does the ranking.
 */
export function evaluateFraudRules(
  values: Readonly<Record<string, number | string>>,
  context: FraudRuleContext = {},
): { decision: FraudDecisionValue; reasonCodes: FraudReasonCode[] } {
  const reasons: FraudReasonCode[] = [];
  let decision: FraudDecisionValue = "approve";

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

  return { decision, reasonCodes: reasons };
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
}

/** Full assessment: score -> thresholds -> rules -> explained decision. */
export function assessFraud(input: AssessFraudInput): FraudAssessment {
  const thresholds = validateThresholds(input.policy.thresholds);
  if (!Number.isFinite(input.score)) {
    throw new Error("Fraud score must be a finite number");
  }
  const score = Math.min(Math.max(input.score, 0), 1);
  const modelDecision = scoreToDecision(score, thresholds);
  const rules = evaluateFraudRules(input.values, input.context);
  const decision = maxDecision(modelDecision, rules.decision);

  const reasonCodes: FraudReasonCode[] = [];
  if (!rules.reasonCodes.some((reason) => reason.code === "RC_VELOCITY_1H")) {
    // Rules can already contribute a velocity reason; signals fill the rest.
    reasonCodes.push(...describeFraudSignals(input.values));
  } else {
    reasonCodes.push(
      ...describeFraudSignals(input.values).filter((reason) => reason.code !== "RC_VELOCITY_1H"),
    );
  }
  reasonCodes.push(...rules.reasonCodes);

  if (modelDecision !== "approve") {
    const band =
      modelDecision === "block"
        ? `at or above the block threshold ${thresholds.block.toFixed(3)}`
        : `between the review threshold ${thresholds.review.toFixed(3)} and the block threshold ${thresholds.block.toFixed(3)}`;
    reasonCodes.unshift({
      code: "RC_MODEL_HIGH_SCORE",
      label: modelDecision === "block" ? "High fraud score" : "Elevated fraud score",
      detail: `Model score ${score.toFixed(3)} is ${band}.`,
      source: "model",
    });
  }

  const explanations = reasonCodes.map((reason) => `${reason.label}: ${reason.detail}`);
  explanations.push(
    decision === "approve"
      ? `Model score ${score.toFixed(3)} is below the review threshold ${thresholds.review.toFixed(3)}; payment approved.`
      : decision === "review"
        ? "Sent to the analyst queue: a review flag is a candidate, not a confirmed fraud."
        : "Payment blocked; the queue keeps it for post-hoc analyst review.",
  );

  return {
    decision,
    modelDecision,
    ruleDecision: rules.decision,
    score,
    thresholds,
    reasonCodes,
    explanations,
    modelVersion: input.policy.modelVersion,
  };
}
