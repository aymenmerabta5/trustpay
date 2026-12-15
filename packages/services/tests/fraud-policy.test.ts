import { describe, expect, it } from "bun:test";
import {
  FRAUD_DECISION_SEVERITY,
  assessFraud,
  dedupeReasonCodes,
  maxDecision,
  type FraudReasonCode,
} from "../src/risk/fraud/policy";

const policy = { thresholds: { review: 0.2, block: 0.6 }, modelVersion: "test" };

function reason(code: string, source: FraudReasonCode["source"], detail: string): FraudReasonCode {
  return { code, label: code, detail, source };
}

describe("fraud reason codes", () => {
  it("emits the SIM-swap code once, keeping the rule's concrete detail", () => {
    const assessment = assessFraud({
      score: 0.1,
      values: { failed_pins_1h: 4, device_is_new: 1, device_age_days: 0 },
      policy,
    });
    const simSwap = assessment.reasonCodes.filter((r) => r.code === "RC_SIM_SWAP_PATTERN");
    expect(simSwap).toHaveLength(1);
    expect(simSwap[0]?.source).toBe("rule");
    expect(simSwap[0]?.detail).toContain("4 failed PIN(s)");
    expect(new Set(assessment.reasonCodes.map((r) => r.code)).size).toBe(
      assessment.reasonCodes.length,
    );
  });

  it("emits the velocity code once when both the rule and the signal fire", () => {
    const assessment = assessFraud({
      score: 0.05,
      values: {
        payer_txn_count_1h: 12,
        device_txn_count_1h: 12,
        merchant_txn_count_1h: 2,
        velocity_max: 12,
      },
      policy,
    });
    const velocity = assessment.reasonCodes.filter((r) => r.code === "RC_VELOCITY_1H");
    expect(velocity).toHaveLength(1);
    expect(velocity[0]?.source).toBe("rule");
    expect(velocity[0]?.detail).toContain("12 payments");
  });

  it("never repeats a code even when signals and rules overlap", () => {
    const assessment = assessFraud({
      score: 0.7,
      values: {
        failed_pins_1h: 4,
        device_is_new: 1,
        device_age_days: 0,
        payer_txn_count_1h: 12,
        device_txn_count_1h: 12,
        merchant_txn_count_1h: 12,
        velocity_max: 12,
        amount_channel_z: 4,
        ip_mismatch: 1,
        geo_mismatch: 1,
        channel: "internet",
      },
      policy,
    });
    const codes = assessment.reasonCodes.map((r) => r.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes[0]).toBe("RC_MODEL_HIGH_SCORE");
  });

  it("dedupe keeps the first position and the most informative source", () => {
    const codes = dedupeReasonCodes([
      reason("RC_X", "signal", "short"),
      reason("RC_Y", "rule", "other"),
      reason("RC_X", "rule", "a much more specific rule detail"),
      reason("RC_X", "signal", "even longer but only a signal detail"),
    ]);
    expect(codes.map((r) => r.code)).toEqual(["RC_X", "RC_Y"]);
    expect(codes[0]?.source).toBe("rule");
    expect(codes[0]?.detail).toBe("a much more specific rule detail");
  });

  it("keeps the longer detail when the source is the same", () => {
    const codes = dedupeReasonCodes([
      reason("RC_X", "signal", "short"),
      reason("RC_X", "signal", "a longer signal detail"),
    ]);
    expect(codes).toHaveLength(1);
    expect(codes[0]?.detail).toBe("a longer signal detail");
  });
});

describe("trust-aware policy", () => {
  it("lowers a cost-driven challenge for a trusted beneficiary at low model risk", () => {
    const base = {
      score: 0.2,
      values: { amount_dzd: 500, payer_txn_count_1h: 1 },
      policy: { thresholds: { review: 0.2, block: 0.6 }, modelVersion: "test" },
    };
    const challenged = assessFraud(base);
    expect(challenged.action).toBe("challenge");
    expect(challenged.challengeIntent?.kind).toBe("otp");
    const trusted = assessFraud({
      ...base,
      context: { trust: { trustedBeneficiary: true } },
    });
    expect(trusted.decision).toBe("approve");
    expect(trusted.action).toBe("approve");
    expect(trusted.challengeIntent).toBeNull();
    expect(trusted.reasonCodes.map((reason) => reason.code)).toContain("RC_TRUSTED_BENEFICIARY");
  });

  it("does not lower a model review even when the beneficiary is trusted", () => {
    const assessment = assessFraud({
      score: 0.5,
      values: { amount_dzd: 500 },
      policy: { thresholds: { review: 0.2, block: 0.6 }, modelVersion: "test" },
      context: { trust: { trustedBeneficiary: true } },
    });
    expect(assessment.decision).not.toBe("approve");
  });

  it("raises for a high-risk merchant even when pre-scoring approves", () => {
    const assessment = assessFraud({
      score: 0.01,
      values: {},
      policy,
      context: {
        preScoring: { decision: "approve", reasonCodes: [] },
        trust: { merchantTrustTier: "high_risk", merchantComplaintRate30d: 0.2 },
      },
    });
    expect(assessment.ruleDecision).toBe("review");
    expect(assessment.decision).toBe("review");
    expect(assessment.reasonCodes.map((reason) => reason.code)).toContain("RC_MERCHANT_REPUTATION");
  });

  it("keeps relief disabled when reputation risk is present", () => {
    const assessment = assessFraud({
      score: 0.2,
      values: { amount_dzd: 500 },
      policy: { thresholds: { review: 0.2, block: 0.6 }, modelVersion: "test" },
      context: {
        trust: { trustedBeneficiary: true, merchantTrustTier: "high_risk" },
      },
    });
    expect(assessment.action).not.toBe("approve");
  });
});

describe("multi-window and burst-shape consumers", () => {
  const cases: { name: string; values: Record<string, number>; code: string }[] = [
    {
      name: "one-minute burst",
      values: { payer_txn_count_1m: 3 },
      code: "RC_BURST_1M",
    },
    {
      name: "sudden frequency change",
      values: { payer_txn_count_1m: 3, payer_txn_count_1h: 3 },
      code: "RC_FREQUENCY_SPIKE",
    },
    {
      name: "sustained 24h velocity",
      values: { payer_txn_count_24h: 30 },
      code: "RC_VELOCITY_MULTI_WINDOW",
    },
    {
      name: "average amount jump",
      values: { amount_dzd: 10_000, payer_txn_count_1h: 5, payer_avg_amount_1h: 1_000 },
      code: "RC_AMOUNT_VELOCITY",
    },
    {
      name: "machine burst shape",
      values: { burst_count: 5, burst_median_gap_ms: 30_000 },
      code: "RC_BURST_SHAPE",
    },
    {
      name: "shared beneficiary",
      values: { beneficiary_distinct_payers: 3 },
      code: "RC_SHARED_BENEFICIARY",
    },
  ];
  for (const testCase of cases) {
    it(`raises to review on ${testCase.name}`, () => {
      const assessment = assessFraud({ score: 0.01, values: testCase.values, policy });
      expect(assessment.decision).toBe("review");
      expect(assessment.reasonCodes.map((reason) => reason.code)).toContain(testCase.code);
    });
  }
});

describe("pre-scoring validator seam", () => {
  it("merges pre-scoring reasons and can only raise severity", () => {
    const assessment = assessFraud({
      score: 0.01,
      values: {},
      policy,
      context: {
        preScoring: {
          decision: "block",
          reasonCodes: [reason("RC_QR_UNKNOWN_MERCHANT", "rule", "Unknown merchant.")],
        },
      },
    });
    expect(assessment.modelDecision).toBe("approve");
    expect(assessment.ruleDecision).toBe("block");
    expect(assessment.decision).toBe("block");
    expect(assessment.reasonCodes.map((r) => r.code)).toContain("RC_QR_UNKNOWN_MERCHANT");
  });

  it("keeps the model decision when pre-scoring only explains", () => {
    const assessment = assessFraud({
      score: 0.7,
      values: {},
      policy,
      context: {
        preScoring: {
          decision: "approve",
          reasonCodes: [reason("RC_QR_STATIC_CODE", "signal", "Static merchant code.")],
        },
      },
    });
    expect(assessment.ruleDecision).toBe("approve");
    expect(assessment.decision).toBe("block");
    expect(assessment.reasonCodes.map((r) => r.code)).toContain("RC_QR_STATIC_CODE");
  });

  it("rejects an unknown pre-scoring decision", () => {
    expect(() =>
      assessFraud({
        score: 0.1,
        values: {},
        policy,
        context: { preScoring: { decision: "deny" as never } },
      }),
    ).toThrow("Unknown pre-scoring decision: deny");
  });

  it("rejects falsy invalid pre-scoring decisions instead of bypassing the guard", () => {
    for (const decision of ["", 0, null]) {
      expect(() =>
        assessFraud({
          score: 0.9,
          values: {},
          policy,
          context: { preScoring: { decision: decision as never } },
        }),
      ).toThrow("Unknown pre-scoring decision");
    }
  });

  it("rejects malformed pre-scoring reason entries", () => {
    const score = (reasonCodes: unknown) =>
      assessFraud({
        score: 0.1,
        values: {},
        policy,
        context: { preScoring: { reasonCodes: reasonCodes as never } },
      });
    expect(() => score([null])).toThrow("Invalid pre-scoring reason code");
    expect(() => score([{ code: "RC_X", label: "x", detail: "d", source: "model" }])).toThrow(
      "Invalid pre-scoring reason source",
    );
    expect(() => score("not-an-array")).toThrow("must be an array");
  });

  it("rejects policy-owned reason codes from a validator", () => {
    expect(() =>
      assessFraud({
        score: 0.7,
        values: {},
        policy,
        context: {
          preScoring: { reasonCodes: [reason("RC_MODEL_HIGH_SCORE", "signal", "injected")] },
        },
      }),
    ).toThrow("Reserved pre-scoring reason code: RC_MODEL_HIGH_SCORE");
  });

  it("rejects validator reasons that collide with policy rule or signal codes", () => {
    for (const code of ["RC_SIM_SWAP_PATTERN", "RC_NEW_DEVICE", "RC_VELOCITY_1H"]) {
      expect(() =>
        assessFraud({
          score: 0.1,
          values: {
            failed_pins_1h: 4,
            device_is_new: 1,
            device_age_days: 0,
            payer_txn_count_1h: 12,
            velocity_max: 12,
          },
          policy,
          context: { preScoring: { reasonCodes: [reason(code, "rule", "x".repeat(300))] } },
        }),
      ).toThrow(`Reserved pre-scoring reason code: ${code}`);
    }
  });

  it("rejects sparse, malformed and non-object pre-scoring containers", () => {
    const score = (context: unknown) =>
      assessFraud({ score: 0.1, values: {}, policy, context: context as never });
    expect(() => score({ preScoring: { reasonCodes: Array.from({ length: 2 }) } })).toThrow(
      "Invalid pre-scoring reason code",
    );
    expect(() => score({ preScoring: "block" })).toThrow("Invalid pre-scoring context");
    expect(() => score({ preScoring: [] })).toThrow("Invalid pre-scoring context");
  });

  it("freezes the severity table and rejects unknown decisions in maxDecision", () => {
    expect(() => {
      (FRAUD_DECISION_SEVERITY as Record<string, number>).bogus = 99;
    }).toThrow();
    expect(() => maxDecision("block", "" as never)).toThrow("Unknown fraud decision");
    expect(() => maxDecision("" as never, "block")).toThrow("Unknown fraud decision");
  });

  it("rejects unnormalized variants of reserved codes", () => {
    for (const code of [
      "RC_MODEL_HIGH_SCORE ",
      "rc_model_high_score",
      "RC_MODEL_HIGH_SCORE\u200b",
      "RC_MODEL_HIGH_SCORE\nFAKE",
      "RC_BLACKLIST_MATCH",
      "RC_SIM_SWAP_PATTERN",
    ]) {
      expect(() =>
        assessFraud({
          score: 0.7,
          values: {},
          policy,
          context: { preScoring: { reasonCodes: [reason(code, "rule", "forged")] } },
        }),
      ).toThrow(/Invalid pre-scoring reason code|Reserved pre-scoring reason code/);
    }
  });

  it("rejects non-plain pre-scoring containers", () => {
    expect(() =>
      assessFraud({
        score: 0.1,
        values: {},
        policy,
        context: { preScoring: new Map() as never },
      }),
    ).toThrow("Invalid pre-scoring context");
  });
});

describe("multi-window velocity policy inputs", () => {
  it("explains sustained 7-day velocity without touching the model features", () => {
    const assessment = assessFraud({
      score: 0.05,
      values: {
        payer_txn_count_1h: 1,
        payer_txn_count_7d: 80,
        device_txn_count_7d: 3,
        velocity_max: 1,
      },
      policy,
    });
    expect(assessment.reasonCodes.map((reason) => reason.code)).toContain(
      "RC_VELOCITY_MULTI_WINDOW",
    );
    expect(assessment.modelDecision).toBe("approve");
  });

  it("raises a shared-device network to review", () => {
    const assessment = assessFraud({
      score: 0.02,
      values: { velocity_shared_device_payers: 3 },
      policy,
    });
    expect(assessment.decision).toBe("review");
    expect(assessment.reasonCodes.map((reason) => reason.code)).toContain(
      "RC_SHARED_ENTITY_NETWORK",
    );
  });

  it("keeps a two-payer shared device as a signal only", () => {
    const assessment = assessFraud({
      score: 0.02,
      values: { velocity_shared_device_payers: 2 },
      policy,
    });
    expect(assessment.decision).toBe("approve");
    expect(assessment.reasonCodes.map((reason) => reason.code)).toContain(
      "RC_VELOCITY_MULTI_WINDOW",
    );
    expect(assessment.reasonCodes.map((reason) => reason.code)).not.toContain(
      "RC_SHARED_ENTITY_NETWORK",
    );
  });
});

describe("trust reason codes", () => {
  it("surfaces trust signals as advisory reasons without changing the model vector", () => {
    const assessment = assessFraud({
      score: 0.02,
      values: { amount_dzd: 900 },
      policy,
      context: {
        preScoring: {
          reasonCodes: [
            reason("RC_NEW_BENEFICIARY", "signal", "No prior history for this beneficiary."),
            reason("RC_DEVICE_UNBOUND", "signal", "The paying device has no binding."),
          ],
        },
      },
    });
    const codes = assessment.reasonCodes.map((entry) => entry.code);
    expect(codes).toContain("RC_NEW_BENEFICIARY");
    expect(codes).toContain("RC_DEVICE_UNBOUND");
    expect(assessment.ruleDecision).toBe("approve");
    expect(assessment.modelDecision).toBe("approve");
  });

  it("rejects invalid calibrated probabilities", () => {
    for (const key of ["costProbability", "calibratedScore", "productionProbability"] as const) {
      expect(() =>
        assessFraud({
          score: 0.3,
          values: {},
          policy,
          [key]: 1.5,
        }),
      ).toThrow(new RegExp(key));
    }
  });
});
