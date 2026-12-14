import { describe, expect, test } from "bun:test";
import { selectChunks } from "../src/retrieval/policy";
import type { RetrievedChunk } from "../src/retrieval/contracts";

function chunk(
  id: string,
  artifactId: string,
  tokenEstimate = 10,
  injectionRisk = false,
): RetrievedChunk {
  return {
    chunkId: id,
    chunkUid: `uid_${id}`,
    artifactId,
    documentId: `${artifactId}.md`,
    title: artifactId,
    sectionCode: "section",
    sectionHeading: "Section",
    sectionPath: ["Section"],
    content: `content ${id}`,
    contextNote: "note",
    language: "en",
    documentType: "knowledge_base",
    sourceId: "trustpay-docs",
    sourceName: "docs",
    authorityLevel: 2,
    entityIds: [],
    tokenEstimate,
    injectionRisk,
    embeddingModel: "test",
    citation: { chunkId: id, label: id },
    scores: { rrf: 1 },
  };
}

describe("selectChunks", () => {
  test("caps chunks per artifact but lets other artifacts through", () => {
    const result = selectChunks({
      candidates: [chunk("a1", "a"), chunk("a2", "a"), chunk("a3", "a"), chunk("b1", "b")],
      limit: 10,
      maxChunksPerArtifact: 2,
    });
    expect(result.selected.map((item) => item.chunkId)).toEqual(["a1", "a2", "b1"]);
  });

  test("stops at the token budget", () => {
    const result = selectChunks({
      candidates: [chunk("a1", "a", 40), chunk("b1", "b", 40), chunk("c1", "c", 40)],
      limit: 10,
      tokenBudget: 90,
    });
    expect(result.selected.map((item) => item.chunkId)).toEqual(["a1", "b1"]);
    expect(result.droppedForTokenBudget).toBe(1);
    expect(result.estimatedContextTokens).toBe(80);
  });

  test("never selects an injection-flagged chunk", () => {
    const result = selectChunks({
      candidates: [chunk("a1", "a", 10, true), chunk("b1", "b")],
      limit: 10,
    });
    expect(result.selected.map((item) => item.chunkId)).toEqual(["b1"]);
    expect(result.droppedForInjection).toBe(1);
  });

  test("respects the limit", () => {
    const result = selectChunks({
      candidates: [chunk("a1", "a"), chunk("b1", "b"), chunk("c1", "c")],
      limit: 2,
    });
    expect(result.selected).toHaveLength(2);
  });
});
