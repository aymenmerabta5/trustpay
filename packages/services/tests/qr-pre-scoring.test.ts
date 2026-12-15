import { describe, expect, it } from "bun:test";
import { qrPreScoringContext, qrVerificationSummary } from "../src/risk/qr/qr-pre-scoring";
import type { QrValidationResult } from "../src/risk/qr/qr-integrity";

const reason = {
  code: "RC_QR_UNKNOWN_MERCHANT",
  label: "Unknown merchant",
  detail: "Merchant reference is not in the registry.",
  source: "rule" as const,
};

function result(overrides: Partial<QrValidationResult>): QrValidationResult {
  return {
    ok: true,
    kind: "payment",
    hardRejects: [],
    warnings: [],
    displayMerchantName: "Cafe Alger SARL",
    boundAmountDzd: 1500,
    isDynamic: true,
    reasonCodes: [],
    ...overrides,
  };
}

describe("qrPreScoringContext", () => {
  it("blocks on any hard reject and carries its reasons", () => {
    const context = qrPreScoringContext(
      result({ ok: false, hardRejects: ["unknown_merchant"], reasonCodes: [reason] }),
    );
    expect(context.decision).toBe("block");
    expect(context.reasonCodes).toEqual([reason]);
  });

  it("never raises the decision for warnings alone", () => {
    const context = qrPreScoringContext(result({ warnings: ["gallery_scan"] }));
    expect(context.decision).toBe("approve");
  });
});

describe("qrVerificationSummary", () => {
  it("exposes the verified merchant and bound amount without raw ids", () => {
    const summary = qrVerificationSummary(result({}), true);
    expect(summary).toEqual({
      merchantName: "Cafe Alger SARL",
      merchantTrusted: true,
      isDynamic: true,
      hardRejects: [],
      warnings: [],
      boundAmountDzd: 1500,
    });
    expect(JSON.stringify(summary)).not.toContain("M-0001");
  });

  it("copies the arrays instead of aliasing the validation result", () => {
    const source = result({ warnings: ["gallery_scan"] });
    const summary = qrVerificationSummary(source, false);
    summary.warnings.push("url_scheme");
    expect(source.warnings).toEqual(["gallery_scan"]);
  });
});
