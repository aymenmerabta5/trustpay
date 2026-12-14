import { describe, expect, test } from "bun:test";
import { createIngestService } from "../src/retrieval/ingest";
import type {
  ChunkRecordInput,
  EmbeddingPort,
  IndexMetaInput,
  RetrievalIndexWriterPort,
  TermPostingInput,
} from "../src/retrieval/ports";

const embedding: EmbeddingPort = {
  model: "test-embedding",
  revision: "rev-1",
  dimensions: 4,
  async embedQuery() {
    return [1, 0, 0, 0];
  },
  async embedDocuments(texts) {
    return texts.map((_, index) => {
      const vector = [0, 0, 0, 0];
      vector[index % 4] = 1;
      return vector;
    });
  },
};

function createWriter() {
  const documents: string[] = [];
  const chunks: ChunkRecordInput[] = [];
  const postings: TermPostingInput[] = [];
  const metas: IndexMetaInput[] = [];
  const statsModels: (string | undefined)[] = [];
  let pruned = 0;
  const writer: RetrievalIndexWriterPort = {
    async upsertDocument(record) {
      documents.push(record.artifactId);
    },
    async replaceChunks(artifactId, rows) {
      chunks.push(...rows.filter((row) => row.artifactId === artifactId));
    },
    async replaceChunkTerms(_ids, rows) {
      postings.push(...rows);
    },
    async writeIndexMeta(meta) {
      metas.push(meta);
    },
    async readIndexStats(model) {
      statsModels.push(model);
      return { chunkCount: chunks.length, averageDocumentLength: 9 };
    },
    async pruneDocuments() {
      return pruned;
    },
    async analyze() {
      pruned += 0;
    },
  };
  return { writer, documents, chunks, postings, metas, statsModels };
}

const markdown = `# Wallet

The wallet shows available and held balances.

## Top-ups

Top up from a simulated bank account.
`;

describe("ingest service", () => {
  test("chunks, embeds, posts terms and writes index metadata", async () => {
    const { writer, documents, chunks, postings, metas, statsModels } = createWriter();
    const service = createIngestService({ embedding, writer });
    const report = await service.ingest([
      {
        document: {
          artifactId: "kb_wallet",
          documentId: "wallet.md",
          title: "Wallet",
          sourceId: "trustpay-docs",
          sourceName: "trustpay documentation",
          documentType: "knowledge_base",
          language: "en",
          entityIds: ["product:wallet"],
        },
        markdown,
      },
    ]);

    expect(documents).toEqual(["kb_wallet"]);
    expect(report.documents).toBe(1);
    expect(report.chunks).toBeGreaterThan(0);
    expect(chunks).toHaveLength(report.chunks);
    expect(postings.length).toBeGreaterThan(0);
    expect(metas[0]?.tokenizerVersion).toBe("lexical-fold-v1");
    expect(metas[0]?.embeddingModel).toBe("test-embedding");
    expect(metas[0]?.averageDocumentLength).toBe(9);
    expect(statsModels).toEqual(["test-embedding"]);
    for (const chunk of chunks) {
      expect(chunk.embedding).toHaveLength(4);
      expect(chunk.termCount).toBeGreaterThan(0);
      expect(chunk.entityIds).toEqual(["product:wallet"]);
    }
  });

  test("rejects an embedder that returns the wrong number of vectors", async () => {
    const { writer } = createWriter();
    const broken: EmbeddingPort = {
      ...embedding,
      async embedDocuments() {
        return [];
      },
    };
    const service = createIngestService({ embedding: broken, writer });
    expect(
      service.ingest([
        {
          document: {
            artifactId: "kb_wallet",
            documentId: "wallet.md",
            title: "Wallet",
            sourceId: "trustpay-docs",
            sourceName: "docs",
            documentType: "knowledge_base",
            language: "en",
          },
          markdown,
        },
      ]),
    ).rejects.toThrow(/vectors/);
  });
});
