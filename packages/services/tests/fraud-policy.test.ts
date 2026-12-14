import { describe, expect, it } from "bun:test";
import { assessFraud, dedupeReasonCodes, type FraudReasonCode } from "../src/risk/fraud/policy";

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
