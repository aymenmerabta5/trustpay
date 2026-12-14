import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  chunkMarkdownDocument,
  knowledgeArtifactId,
  type ChunkSourceDocument,
} from "@repo/modules/retrieval";

/**
 * The golden set cites positional chunk ids. Any corpus edit that shifts
 * sections or ordinals silently invalidates it, so re-chunk the committed
 * Markdown with the real chunker (no database, no embeddings) and prove every
 * expected id still exists.
 */

const knowledgeDir = join(import.meta.dir, "../../../data/knowledge");
const corpusDir = join(knowledgeDir, "trustpay");
const goldenFile = join(knowledgeDir, "eval", "golden.json");

interface GoldenCase {
  readonly id: string;
  readonly question: string;
  readonly expectedChunkIds?: readonly string[];
}

function corpusChunkIds(): Set<string> {
  const ids = new Set<string>();
  const files = readdirSync(corpusDir)
    .filter((name) => name.endsWith(".md"))
    .sort();
  for (const file of files) {
    const document: ChunkSourceDocument = {
      artifactId: knowledgeArtifactId(file),
      documentId: file,
      title: file,
      sourceId: "trustpay-docs",
      sourceName: "trustpay documentation",
      documentType: "knowledge_base",
      language: "en",
    };
    const { chunks } = chunkMarkdownDocument(document, readFileSync(join(corpusDir, file), "utf8"));
    for (const chunk of chunks) ids.add(chunk.chunkId);
  }
  return ids;
}

describe("golden set", () => {
  test("every expected chunk id still exists in the chunked corpus", () => {
    const chunkIds = corpusChunkIds();
    expect(chunkIds.size).toBeGreaterThan(0);

    const golden = JSON.parse(readFileSync(goldenFile, "utf8")) as GoldenCase[];
    expect(golden.length).toBeGreaterThan(0);

    const missing: string[] = [];
    for (const item of golden) {
      for (const expected of item.expectedChunkIds ?? []) {
        if (!chunkIds.has(expected)) missing.push(`${item.id}: ${expected}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
