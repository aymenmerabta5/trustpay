// Amount-aware, cost-sensitive decision layer for the TrustPay QR fraud detector.
//
// The model score stays a probability, but the action is no longer decided by
// the probability alone. For a payment of amount A and fraud probability p we
// compare the expected loss of each option:
//
//   approve   : p * A
//   challenge : p * A * residualAfterChallenge + (1 - p) * challengeFriction
//   hold      : p * A * residualAfterHold      + (1 - p) * holdFriction
//   review    : p * A * residualAfterReview    + reviewCost
//   block     : p * A * residualAfterBlock     + (1 - p) * falseBlockCost
//
// Friction is a fixed operational cost plus the abandonment loss valued at the
// PSP margin, so a large payment is never cheaper to block merely because it is
// large: the fraud loss grows with A while the friction grows with A * margin.
//
// Guardrails on top of the cost table keep the policy legible:
//   - a block needs a per-band confidence floor (higher bands need more proof);
//   - nothing is blocked inside the review band;
//   - low amount + uncertainty -> challenge;
//   - high amount + uncertainty -> hold settlement;
//   - high amount + high score -> block.
//
// The internal action is mapped back to the required three outputs
// (approve / review / block): challenge, hold and review all surface as
// `review`, because the payment is not refused.
//
// Pure module: no `server-only`, DB or network imports.

import type { FraudDecisionValue, FraudThresholds } from "./policy";

export type FraudAction = "approve" | "review" | "challenge" | "hold" | "block";

export type FraudAmountBand = "micro" | "low" | "medium" | "high" | "very_high";

export interface FraudAmountBandSpec {
  band: FraudAmountBand;
  /** Exclusive upper bound in DZD; null for the open-ended top band. */
  maxAmountDzd: number | null;
  /** Multiplier applied to the model's base review threshold. */
  reviewMultiplier: number;
  /** Multiplier applied to the model's base block threshold. */
  blockMultiplier: number;
  /**
   * Minimum fraud probability before an irreversible block is allowed. The
   * larger the amount, the more proof a block needs: a wrong block on a
   * 400,000 DZD payment is far more damaging than on a 500 DZD one.
   */
  blockConfidenceFloor: number;
}

/**
 * Amount bands in DZD. Thresholds tighten as the amount grows (a 400,000 DZD
 * payment deserves more scrutiny at the same score) while the block floor
 * rises (a large payment deserves more proof before an irreversible block).
 */
export const FRAUD_AMOUNT_BANDS: readonly FraudAmountBandSpec[] = [
  {
    band: "micro",
    maxAmountDzd: 1_000,
    reviewMultiplier: 1.25,
    blockMultiplier: 1.5,
    blockConfidenceFloor: 0.5,
  },
  {
    band: "low",
    maxAmountDzd: 10_000,
    reviewMultiplier: 1.1,
    blockMultiplier: 1.15,
    blockConfidenceFloor: 0.5,
  },
  {
    band: "medium",
    maxAmountDzd: 50_000,
    reviewMultiplier: 1,
    blockMultiplier: 1,
    blockConfidenceFloor: 0.6,
  },
  {
    band: "high",
    maxAmountDzd: 200_000,
    reviewMultiplier: 0.85,
    blockMultiplier: 0.9,
    blockConfidenceFloor: 0.8,
  },
  {
    band: "very_high",
    maxAmountDzd: null,
    reviewMultiplier: 0.7,
    blockMultiplier: 0.8,
    blockConfidenceFloor: 0.9,
  },
];

/**
 * Cost matrix: what each outcome costs, in DZD. Friction = fixed cost +
 * abandonment rate * amount * margin rate (an abandoned payment loses the fee,
 * not the whole amount).
 */
export interface FraudCostMatrix {
  /** Fixed operational cost of an OTP/biometric challenge. */
  challengeFixedCostDzd: number;
  /** Share of legitimate challenged customers who abandon the payment. */
  challengeAbandonmentRate: number;
  /** Fixed operational cost of holding settlement (support, delay). */
  holdFixedCostDzd: number;
  /** Share of legitimate held customers who abandon the payment. */
  holdAbandonmentRate: number;
  /** Holds are only meaningful above this amount (DZD). */
  holdMinAmountDzd: number;
  /** Fixed cost of a manual analyst review. */
  reviewFixedCostDzd: number;
  /** Fixed cost of a wrong block: support, complaint, churn. */
  falseBlockFixedCostDzd: number;
  /** Share of legitimate blocked customers lost for good. */
  falseBlockChurnRate: number;
  /** PSP margin on the payment; values an abandoned payment. */
  marginRate: number;
  /** Probability fraud still succeeds after a passed challenge. */
  challengeResidualFraudRate: number;
  /** Probability fraud still succeeds after a settlement hold. */
  holdResidualFraudRate: number;
  /** Probability a manual review still misses the fraud. */
  reviewResidualFraudRate: number;
  /** Probability a block does not prevent the loss (retry, chargeback). */
  blockResidualFraudRate: number;
}

export const DEFAULT_FRAUD_COST_MATRIX: FraudCostMatrix = {
  challengeFixedCostDzd: 50,
  challengeAbandonmentRate: 0.05,
  holdFixedCostDzd: 120,
  holdAbandonmentRate: 0.1,
  holdMinAmountDzd: 50_000,
  reviewFixedCostDzd: 250,
  falseBlockFixedCostDzd: 500,
  falseBlockChurnRate: 0.5,
  marginRate: 0.02,
  challengeResidualFraudRate: 0.12,
  holdResidualFraudRate: 0.03,
  reviewResidualFraudRate: 0.02,
  blockResidualFraudRate: 0,
};

export interface FraudActionCosts {
  approve: number;
  review: number;
  challenge: number;
  hold: number;
  block: number;
}

export interface FraudCostFriction {
  challenge: number;
  hold: number;
  block: number;
}

export interface FraudCostDecision {
  action: FraudAction;
  /** Required three-output decision: challenge/hold/review surface as review. */
  decision: FraudDecisionValue;
  amountBand: FraudAmountBand;
  /** Effective thresholds for this amount band. */
  thresholds: FraudThresholds;
  fraudProbability: number;
  amountDzd: number;
  /** p * amount: the loss if the payment is approved. */
  expectedFraudLossDzd: number;
  costs: FraudActionCosts;
  /** Expected cost of the action the policy chose. */
  chosenCostDzd: number;
  friction: FraudCostFriction;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), 1);
}

function clampThreshold(value: number): number {
  return Math.min(Math.max(value, 0.001), 0.999);
}

export function amountBandFor(amountDzd: number): FraudAmountBandSpec {
  const amount = Number.isFinite(amountDzd) && amountDzd > 0 ? amountDzd : 0;
  for (const spec of FRAUD_AMOUNT_BANDS) {
    if (spec.maxAmountDzd === null || amount < spec.maxAmountDzd) return spec;
  }
  return FRAUD_AMOUNT_BANDS[FRAUD_AMOUNT_BANDS.length - 1]!;
}

/** Per-amount-band thresholds; always ordered review < block. */
export function thresholdsForAmount(base: FraudThresholds, amountDzd: number): FraudThresholds {
  const band = amountBandFor(amountDzd);
  const review = clampThreshold(base.review * band.reviewMultiplier);
  const block = clampThreshold(Math.max(base.block * band.blockMultiplier, review + 0.001));
  return { review, block };
}

export function fraudActionCosts(input: {
  probability: number;
  amountDzd: number;
  matrix: FraudCostMatrix;
}): { costs: FraudActionCosts; friction: FraudCostFriction } {
  const probability = clamp01(input.probability);
  const amountDzd = Number.isFinite(input.amountDzd) && input.amountDzd > 0 ? input.amountDzd : 0;
  const legit = 1 - probability;
  const matrix = input.matrix;
  const friction: FraudCostFriction = {
    challenge:
      matrix.challengeFixedCostDzd +
      matrix.challengeAbandonmentRate * amountDzd * matrix.marginRate,
    hold: matrix.holdFixedCostDzd + matrix.holdAbandonmentRate * amountDzd * matrix.marginRate,
    block:
      matrix.falseBlockFixedCostDzd + matrix.falseBlockChurnRate * amountDzd * matrix.marginRate,
  };
  return {
    friction,
    costs: {
      approve: probability * amountDzd,
      review: matrix.reviewFixedCostDzd + probability * amountDzd * matrix.reviewResidualFraudRate,
      challenge:
        probability * amountDzd * matrix.challengeResidualFraudRate + legit * friction.challenge,
      hold: probability * amountDzd * matrix.holdResidualFraudRate + legit * friction.hold,
      block: probability * amountDzd * matrix.blockResidualFraudRate + legit * friction.block,
    },
  };
}

const CHEAPEST_ORDER: readonly FraudAction[] = ["approve", "review", "challenge", "hold", "block"];

function cheapestAction(costs: FraudActionCosts, holdAvailable: boolean): FraudAction {
  let best: FraudAction = "approve";
  let bestCost = costs.approve;
  for (const action of CHEAPEST_ORDER) {
    if (action === "hold" && !holdAvailable) continue;
    if (costs[action] < bestCost) {
      best = action;
      bestCost = costs[action];
    }
  }
  return best;
}

/** Map an internal action onto the required three outputs. */
export function actionToDecision(action: FraudAction): FraudDecisionValue {
  if (action === "block") return "block";
  if (action === "approve") return "approve";
  return "review";
}

/** Default internal action for a plain three-output decision. */
export function decisionToAction(decision: FraudDecisionValue): FraudAction {
  return decision;
}

/**
 * Choose the action for one payment. `ruleDecision` is the hard-rule verdict;
 * a rule block always wins (blacklist, SIM-swap pattern).
 */
export function decideFraudAction(input: {
  probability: number;
  amountDzd: number;
  baseThresholds: FraudThresholds;
  matrix?: FraudCostMatrix;
  ruleDecision?: FraudDecisionValue;
}): FraudCostDecision {
  const matrix = input.matrix ?? DEFAULT_FRAUD_COST_MATRIX;
  const probability = clamp01(input.probability);
  const amountDzd = Number.isFinite(input.amountDzd) && input.amountDzd > 0 ? input.amountDzd : 0;
  const band = amountBandFor(amountDzd);
  const thresholds = thresholdsForAmount(input.baseThresholds, amountDzd);
  const { costs, friction } = fraudActionCosts({ probability, amountDzd, matrix });
  const holdAvailable = amountDzd >= matrix.holdMinAmountDzd;
  const cheapest = cheapestAction(costs, holdAvailable);

  let action: FraudAction;
  if (input.ruleDecision === "block") {
    action = "block";
  } else if (probability >= Math.max(thresholds.block, band.blockConfidenceFloor)) {
    // Confident fraud. High-value payments are blocked explicitly; small ones
    // follow the cost table (often a cheaper step-up is enough).
    action =
      band.band === "high" || band.band === "very_high"
        ? "block"
        : cheapest === "approve" || cheapest === "review"
          ? "challenge"
          : cheapest;
  } else if (probability >= thresholds.review) {
    // Uncertain: never block. Step up or hand the case to an analyst.
    if (band.band === "micro" || band.band === "low") {
      action = "challenge";
    } else if (band.band === "very_high") {
      action = "hold";
    } else if (cheapest === "block") {
      action = holdAvailable ? "hold" : "challenge";
    } else if (cheapest === "approve") {
      action = "review";
    } else {
      action = cheapest;
    }
  } else {
    // Below the review threshold only a large expected loss buys friction.
    action = cheapest === "challenge" || cheapest === "hold" ? cheapest : "approve";
    if (action === "hold" && !holdAvailable) action = "challenge";
  }

  if (input.ruleDecision === "review" && action === "approve") action = "review";

  return {
    action,
    decision: actionToDecision(action),
    amountBand: band.band,
    thresholds,
    fraudProbability: probability,
    amountDzd,
    expectedFraudLossDzd: probability * amountDzd,
    costs,
    chosenCostDzd: costs[action],
    friction,
  };
}
