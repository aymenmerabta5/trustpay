import { describe, expect, it } from "bun:test";
import {
  DEFAULT_FRAUD_COST_MATRIX,
  FRAUD_AMOUNT_BANDS,
  actionToDecision,
  amountBandFor,
  decideFraudAction,
  thresholdsForAmount,
  type FraudAction,
} from "../src/risk/fraud/cost-policy";
import { assessFraud } from "../src/risk/fraud/policy";

const thresholds = { review: 0.2, block: 0.6 };

function decide(
  probability: number,
  amountDzd: number,
  ruleDecision?: "approve" | "review" | "block",
) {
  return decideFraudAction({ probability, amountDzd, baseThresholds: thresholds, ruleDecision });
}

describe("amount bands", () => {
  it("classifies the band boundaries with the top band open-ended", () => {
    expect(amountBandFor(0).band).toBe("micro");
    expect(amountBandFor(999.99).band).toBe("micro");
    expect(amountBandFor(1_000).band).toBe("low");
    expect(amountBandFor(9_999).band).toBe("low");
    expect(amountBandFor(10_000).band).toBe("medium");
    expect(amountBandFor(49_999).band).toBe("medium");
    expect(amountBandFor(50_000).band).toBe("high");
    expect(amountBandFor(199_999).band).toBe("high");
    expect(amountBandFor(200_000).band).toBe("very_high");
    expect(amountBandFor(4_000_000).band).toBe("very_high");
    expect(FRAUD_AMOUNT_BANDS.at(-1)?.maxAmountDzd).toBeNull();
  });

  it("tightens thresholds as the amount grows while keeping review < block", () => {
    const micro = thresholdsForAmount(thresholds, 500);
    const medium = thresholdsForAmount(thresholds, 20_000);
    const veryHigh = thresholdsForAmount(thresholds, 400_000);
    expect(micro.review).toBeGreaterThan(medium.review);
    expect(veryHigh.review).toBeLessThan(medium.review);
    expect(veryHigh.block).toBeLessThan(medium.block);
    for (const pair of [micro, medium, veryHigh]) {
      expect(pair.review).toBeGreaterThan(0);
      expect(pair.review).toBeLessThan(pair.block);
      expect(pair.block).toBeLessThan(1);
    }
  });
});

describe("expected-loss action selection", () => {
  it("approves a small payment when the expected fraud loss is below friction", () => {
    const result = decide(0.01, 2_000);
    expect(result.action).toBe("approve");
    expect(result.decision).toBe("approve");
    expect(result.expectedFraudLossDzd).toBeCloseTo(20, 6);
    expect(result.costs.approve).toBeLessThan(result.costs.challenge);
  });

  it("challenges a low-amount, uncertain payment instead of blocking it", () => {
    const result = decide(0.3, 500);
    expect(result.amountBand).toBe("micro");
    expect(result.action).toBe("challenge");
    expect(result.decision).toBe("review");
    expect(result.costs.challenge).toBeLessThan(result.costs.block);
    expect(result.chosenCostDzd).toBe(result.costs.challenge);
  });

  it("blocks a high-amount, high-score payment", () => {
    const result = decide(0.9, 400_000);
    expect(result.amountBand).toBe("very_high");
    expect(result.action).toBe("block");
    expect(result.decision).toBe("block");
  });

  it("holds settlement instead of blocking a very high amount with moderate proof", () => {
    const result = decide(0.3, 400_000);
    expect(result.action).toBe("hold");
    expect(result.decision).toBe("review");
    // Approving would risk the whole amount; a hold is the reversible option.
    expect(result.costs.approve).toBeGreaterThan(result.costs.hold);
    expect(result.costs.approve).toBeGreaterThan(result.costs.challenge);
  });

  it("never blocks inside the review band", () => {
    for (const amount of [200, 2_000, 20_000, 100_000, 400_000]) {
      const result = decide(0.3, amount);
      expect(result.decision).not.toBe("block");
    }
  });

  it("requires more proof before blocking a larger payment", () => {
    // Same probability, different bands: 0.7 blocks a medium payment but only
    // holds a very-high one (floor 0.9).
    expect(decide(0.7, 20_000).action).toBe("block");
    expect(decide(0.7, 400_000).action).toBe("hold");
  });

  it("keeps an irreversible block for hard rules regardless of amount", () => {
    const result = decide(0.01, 100, "block");
    expect(result.action).toBe("block");
    expect(result.decision).toBe("block");
  });

  it("maps every internal action onto the required three outputs", () => {
    const mapping: Record<FraudAction, string> = {
      approve: "approve",
      review: "review",
      challenge: "review",
      hold: "review",
      block: "block",
    };
    for (const [action, decision] of Object.entries(mapping)) {
      expect(actionToDecision(action as FraudAction)).toBe(decision);
    }
  });

  it("uses the default matrix and reports every cost", () => {
    const result = decide(0.5, 80_000);
    expect(result.costs).toEqual({
      approve: expect.any(Number),
      review: expect.any(Number),
      challenge: expect.any(Number),
      hold: expect.any(Number),
      block: expect.any(Number),
    });
    expect(result.friction.challenge).toBe(
      DEFAULT_FRAUD_COST_MATRIX.challengeFixedCostDzd +
        DEFAULT_FRAUD_COST_MATRIX.challengeAbandonmentRate *
          80_000 *
          DEFAULT_FRAUD_COST_MATRIX.marginRate,
    );
    for (const cost of Object.values(result.costs)) expect(cost).toBeGreaterThanOrEqual(0);
  });
});

describe("assessment integration", () => {
  it("exposes the action and the expected-loss breakdown on the assessment", () => {
    const assessment = assessFraud({
      score: 0.3,
      values: { amount_dzd: 500 },
      policy: { thresholds, modelVersion: "test" },
    });
    expect(assessment.action).toBe("challenge");
    expect(assessment.decision).toBe("review");
    expect(assessment.amountBand).toBe("micro");
    expect(assessment.expectedLoss?.costs.challenge).toBeGreaterThan(0);
    expect(assessment.reasonCodes.map((reason) => reason.code)).toContain("RC_STEP_UP_CHALLENGE");
    expect(assessment.explanations.join(" ")).toContain("Expected loss for challenge");
  });

  it("falls back to probability thresholds when the cost layer is disabled", () => {
    const assessment = assessFraud({
      score: 0.3,
      values: { amount_dzd: 500 },
      policy: { thresholds, modelVersion: "test", costMatrix: null },
    });
    expect(assessment.action).toBe("review");
    expect(assessment.decision).toBe("review");
    expect(assessment.amountBand).toBeNull();
    expect(assessment.expectedLoss).toBeNull();
  });

  it("keeps the base thresholds when no amount is supplied", () => {
    const assessment = assessFraud({
      score: 0.3,
      values: {},
      policy: { thresholds, modelVersion: "test" },
    });
    expect(assessment.thresholds).toEqual(thresholds);
    expect(assessment.action).toBe("review");
  });
});
