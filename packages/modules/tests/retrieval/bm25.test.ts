import { describe, expect, test } from "bun:test";
import { bm25Idf, bm25TermScore, scoreBm25 } from "../../src/retrieval/domain/bm25";

describe("bm25", () => {
  test("idf decreases as a term gets more common", () => {
    expect(bm25Idf(1, 100)).toBeGreaterThan(bm25Idf(50, 100));
  });

  test("term score saturates with term frequency", () => {
    const base = {
      documentLength: 100,
      averageDocumentLength: 100,
      idf: 2,
    };
    const once = bm25TermScore({ ...base, termFrequency: 1 });
    const ten = bm25TermScore({ ...base, termFrequency: 10 });
    expect(ten).toBeGreaterThan(once);
    expect(ten).toBeLessThan(once * 10);
  });

  test("length normalization penalizes long documents", () => {
    const input = { termFrequency: 2, idf: 2, averageDocumentLength: 100 };
    const short = bm25TermScore({ ...input, documentLength: 50 });
    const long = bm25TermScore({ ...input, documentLength: 400 });
    expect(short).toBeGreaterThan(long);
  });

  test("aggregates only matching query terms", () => {
    const score = scoreBm25({
      queryTerms: ["card", "dispute", "missing"],
      termFrequencies: new Map([
        ["card", 2],
        ["dispute", 1],
      ]),
      documentLength: 40,
      documentFrequency: new Map([
        ["card", 2],
        ["dispute", 5],
      ]),
      stats: { documentCount: 10, averageDocumentLength: 40 },
    });
    expect(score).toBeGreaterThan(0);
  });
});
