import { describe, expect, it } from "bun:test";
import {
  cohenKappa,
  doubleReviewAgreement,
  sampleForSecondaryReview,
  secondaryReviewMetrics,
  type ReviewableDisposition,
} from "../src/risk/labels/secondary-review";

const DECIDED = new Date("2026-09-01T10:00:00.000Z");

function reviewed(
  overrides: Partial<ReviewableDisposition> & { queueId: string },
): ReviewableDisposition {
  return {
    disposition: "confirmed_fraud",
    source: "analyst",
    analystId: "analyst-1",
    decidedAt: DECIDED,
    ...overrides,
  };
}

describe("secondary review sampling", () => {
  const items = Array.from({ length: 200 }, (_, index) =>
    reviewed({
      queueId: `q${index}`,
      disposition: index % 2 === 0 ? "confirmed_fraud" : "legitimate",
    }),
  );

  it("is deterministic for a seed and independent of input order", () => {
    const first = sampleForSecondaryReview(items, { rate: 0.2, seed: "seed-a" });
    const second = sampleForSecondaryReview([...items].reverse(), { rate: 0.2, seed: "seed-a" });
    expect(second.map((item) => item.queueId)).toEqual(first.map((item) => item.queueId));
    expect(first.length).toBeGreaterThan(0);
    expect(first.length).toBeLessThan(items.length);
  });

  it("changes with the seed and respects rate 0 / 1", () => {
    const a = sampleForSecondaryReview(items, { rate: 0.2, seed: "seed-a" });
    const b = sampleForSecondaryReview(items, { rate: 0.2, seed: "seed-b" });
    expect(b.map((item) => item.queueId)).not.toEqual(a.map((item) => item.queueId));
    expect(sampleForSecondaryReview(items, { rate: 0 })).toEqual([]);
    expect(sampleForSecondaryReview(items, { rate: 1 })).toHaveLength(items.length);
    expect(() => sampleForSecondaryReview(items, { rate: 1.5 })).toThrow(RangeError);
  });

  it("excludes simulated dispositions and caps the sample", () => {
    const mixed = [
      reviewed({ queueId: "sim", source: "simulated" }),
      reviewed({ queueId: "human", source: "analyst" }),
    ];
    expect(sampleForSecondaryReview(mixed, { rate: 1 }).map((item) => item.queueId)).toEqual([
      "human",
    ]);
    expect(sampleForSecondaryReview(items, { rate: 1, maxItems: 7 })).toHaveLength(7);
    expect(sampleForSecondaryReview(mixed, { rate: 1, excludeSimulated: false })).toHaveLength(2);
  });
});

describe("double review agreement", () => {
  it("classifies exact, escalated and conflicting pairs", () => {
    expect(doubleReviewAgreement("confirmed_fraud", "confirmed_fraud")).toEqual({
      agreed: true,
      kind: "agree",
    });
    expect(doubleReviewAgreement("confirmed_fraud", "escalated")).toEqual({
      agreed: false,
      kind: "partial",
    });
    expect(doubleReviewAgreement("confirmed_fraud", "legitimate")).toEqual({
      agreed: false,
      kind: "disagree",
    });
  });
});

describe("Cohen's kappa", () => {
  it("matches the textbook computation", () => {
    // 50 items: both yes 20, A yes/B no 5, A no/B yes 10, both no 15.
    // po = 0.7, pe = 0.5 * 0.6 + 0.5 * 0.4 = 0.5, kappa = 0.4.
    const pairs = [
      ...Array.from({ length: 20 }, () => ({ raterA: "yes", raterB: "yes" })),
      ...Array.from({ length: 5 }, () => ({ raterA: "yes", raterB: "no" })),
      ...Array.from({ length: 10 }, () => ({ raterA: "no", raterB: "yes" })),
      ...Array.from({ length: 15 }, () => ({ raterA: "no", raterB: "no" })),
    ];
    const result = cohenKappa(pairs);
    expect(result.pairs).toBe(50);
    expect(result.observedAgreement).toBeCloseTo(0.7, 12);
    expect(result.expectedAgreement).toBeCloseTo(0.5, 12);
    expect(result.kappa).toBeCloseTo(0.4, 12);
    expect(result.degenerate).toBe(false);
    expect(result.categories).toEqual(["no", "yes"]);
  });

  it("is 1 for perfect agreement across categories and 0 for chance-level agreement", () => {
    const perfect = [
      { raterA: "confirmed_fraud", raterB: "confirmed_fraud" },
      { raterA: "legitimate", raterB: "legitimate" },
    ];
    expect(cohenKappa(perfect).kappa).toBe(1);

    // Independent balanced raters agree by chance only: expected kappa ~ 0.
    const chance = [
      { raterA: "confirmed_fraud", raterB: "confirmed_fraud" },
      { raterA: "confirmed_fraud", raterB: "legitimate" },
      { raterA: "legitimate", raterB: "confirmed_fraud" },
      { raterA: "legitimate", raterB: "legitimate" },
    ];
    expect(cohenKappa(chance).kappa).toBe(0);
  });

  it("handles the degenerate and empty cases explicitly", () => {
    const empty = cohenKappa([]);
    expect(empty).toMatchObject({ kappa: 0, pairs: 0, degenerate: true });
    const single = cohenKappa([{ raterA: "legitimate", raterB: "legitimate" }]);
    expect(single).toMatchObject({ kappa: 1, degenerate: true, observedAgreement: 1 });
    const impossible = cohenKappa([{ raterA: "a", raterB: "a" }]);
    expect(impossible.kappa).toBe(1);
  });
});

describe("secondary review metrics", () => {
  it("reports agreement split and kappa over recorded reviews", () => {
    const metrics = secondaryReviewMetrics([
      { firstDisposition: "confirmed_fraud", secondDisposition: "confirmed_fraud" },
      { firstDisposition: "legitimate", secondDisposition: "legitimate" },
      { firstDisposition: "confirmed_fraud", secondDisposition: "escalated" },
      { firstDisposition: "confirmed_fraud", secondDisposition: "legitimate" },
    ]);
    expect(metrics.reviewed).toBe(4);
    expect(metrics.agreed).toBe(2);
    expect(metrics.partial).toBe(1);
    expect(metrics.disagreed).toBe(1);
    expect(metrics.agreementRate).toBeCloseTo(0.5, 12);
    expect(Number.isFinite(metrics.kappa)).toBe(true);
    expect(secondaryReviewMetrics([]).agreementRate).toBeNull();
  });
});
