import { describe, expect, test } from "bun:test";
import type { Pool } from "pg";
import { createPostgresRetrievalStore } from "../src/adapters/retrieval/postgres";

interface QueryCall {
  readonly text: string;
  readonly values: unknown[];
}

function fakePool(responses: unknown[][]): { pool: Pool; calls: QueryCall[] } {
  const calls: QueryCall[] = [];
  const pool = {
    async query(text: string, values: unknown[] = []) {
      calls.push({ text, values });
      return { rows: responses.shift() ?? [] };
    },
  } as unknown as Pool;
  return { pool, calls };
}

const filter = {};

describe("postgres retrieval store", () => {
  test("dense search filters by embedding revision", async () => {
    const { pool, calls } = fakePool([[{ dimensions: 4 }], [{ chunk_id: "chunk_a", score: 0.5 }]]);
    const store = createPostgresRetrievalStore({ pool });

    const results = await store.denseSearch({
      embedding: [1, 0, 0, 0],
      model: "test-embedding",
      revision: "rev-2",
      limit: 10,
      filter,
    });

    expect(results).toEqual([{ chunkId: "chunk_a", score: 0.5, rank: 1 }]);
    expect(calls[0]!.text).toContain("embedding_revision = $2");
    expect(calls[0]!.values).toEqual(["test-embedding", "rev-2"]);
    expect(calls[1]!.text).toContain("c.embedding_revision =");
    expect(calls[1]!.values).toContain("rev-2");
  });

  test("dense search fails loudly on a dimension mismatch", async () => {
    const { pool, calls } = fakePool([[{ dimensions: 8 }]]);
    const store = createPostgresRetrievalStore({ pool });

    await expect(
      store.denseSearch({
        embedding: [1, 0, 0, 0],
        model: "test-embedding",
        revision: "rev-1",
        limit: 10,
        filter,
      }),
    ).rejects.toThrow(/dimensions/);
    expect(calls).toHaveLength(1);
  });

  test("index stats are scoped to the active embedding model", async () => {
    const { pool, calls } = fakePool([
      [{ chunk_count: 3, average_document_length: 12.5 }],
      [{ chunk_count: 9, average_document_length: 20 }],
    ]);
    const store = createPostgresRetrievalStore({ pool });

    expect(await store.readIndexStats("test-embedding")).toEqual({
      chunkCount: 3,
      averageDocumentLength: 12.5,
    });
    expect(calls[0]!.text).toContain("WHERE embedding_model = $1");
    expect(calls[0]!.values).toEqual(["test-embedding"]);

    expect(await store.readIndexStats()).toEqual({
      chunkCount: 9,
      averageDocumentLength: 20,
    });
    expect(calls[1]!.text).not.toContain("WHERE embedding_model");
  });
});
