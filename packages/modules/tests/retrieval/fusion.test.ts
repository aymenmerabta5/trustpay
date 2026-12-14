import { describe, expect, test } from "bun:test";
import { fuseRankedLists } from "../../src/retrieval/domain/fusion";

const list = (arm: "dense" | "lexical" | "graph", ids: string[], weight?: number) => ({
  arm,
  weight,
  candidates: ids.map((id, index) => ({ id, score: ids.length - index, rank: index + 1 })),
});

describe("fuseRankedLists", () => {
  test("a document present in several arms outranks a single-arm document", () => {
    const fused = fuseRankedLists([list("dense", ["a", "b"]), list("lexical", ["b", "c"])]);
    expect(fused[0]!.id).toBe("b");
    expect(fused[0]!.contributions).toHaveLength(2);
  });

  test("arm weight changes the order", () => {
    const fused = fuseRankedLists([list("dense", ["a"]), list("lexical", ["b"], 5)]);
    expect(fused[0]!.id).toBe("b");
  });

  test("is deterministic for equal scores", () => {
    const run = () =>
      fuseRankedLists([list("dense", ["z"]), list("graph", ["a"])]).map((c) => c.id);
    expect(run()).toEqual(run());
    expect(run()).toEqual(["a", "z"]);
  });

  test("respects the limit", () => {
    const fused = fuseRankedLists([list("dense", ["a", "b", "c"])], { limit: 2 });
    expect(fused.map((c) => c.id)).toEqual(["a", "b"]);
  });

  test("rejects an invalid k", () => {
    expect(() => fuseRankedLists([], { k: 0 })).toThrow();
  });
});
