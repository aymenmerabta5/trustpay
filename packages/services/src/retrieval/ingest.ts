import "server-only";

import {
  LEXICAL_TOKENIZER_VERSION,
  assertValidChunkingResult,
  chunkMarkdownDocument,
  indexTerms,
  sha256Hex,
  termFrequency,
  type ChunkSourceDocument,
} from "@repo/modules/retrieval";
import type { IngestDocumentInput, IngestReport } from "./contracts";
import { RetrievalError } from "./errors";
import type {
  ChunkRecordInput,
  IngestService,
  IngestServiceDependencies,
  TermPostingInput,
} from "./ports";

export function createIngestService(deps: IngestServiceDependencies): IngestService {
  return {
    async ingest(
      documents: readonly IngestDocumentInput[],
      options?: { prune?: boolean },
    ): Promise<IngestReport> {
      const embeddingModel = deps.embedding.model;
      const embeddingRevision = deps.embedding.revision;
      let chunkCount = 0;
      let documentCount = 0;

      for (const input of documents) {
        const source: ChunkSourceDocument = {
          artifactId: input.document.artifactId,
          documentId: input.document.documentId,
          title: input.document.title,
          sourceId: input.document.sourceId,
          sourceName: input.document.sourceName,
          documentType: input.document.documentType,
          language: input.document.language,
          authorityLevel: input.document.authorityLevel,
          entityIds: input.document.entityIds,
          metadata: input.document.metadata,
        };
        const chunking = chunkMarkdownDocument(source, input.markdown, {
          targetTokens: deps.targetTokens,
          maxTokens: deps.maxTokens,
          overlapTokens: deps.overlapTokens,
          contextNotes: deps.contextNotes,
        });
        assertValidChunkingResult(chunking);

        const vectors = await deps.embedding.embedDocuments(
          chunking.chunks.map((chunk) => chunk.contextualizedContent),
        );
        if (vectors.length !== chunking.chunks.length) {
          throw new RetrievalError(
            "RETRIEVAL_EMBEDDING_FAILED",
            `embedder returned ${vectors.length} vectors for ${chunking.chunks.length} chunks`,
          );
        }
        const dimensions = vectors[0]?.length ?? 0;
        if (dimensions === 0) {
          throw new RetrievalError("RETRIEVAL_EMBEDDING_FAILED", "embedder returned empty vectors");
        }
        for (const vector of vectors) {
          if (vector.length !== dimensions || vector.some((value) => !Number.isFinite(value))) {
            throw new RetrievalError(
              "RETRIEVAL_EMBEDDING_FAILED",
              "embedder returned inconsistent or non-finite vectors",
            );
          }
        }

        const chunks: ChunkRecordInput[] = chunking.chunks.map((chunk, index) => ({
          chunkId: chunk.chunkId,
          chunkUid: chunk.chunkUid,
          documentUid: chunk.documentUid,
          artifactId: chunk.artifactId,
          ordinal: chunk.ordinal,
          sectionCode: chunk.sectionCode,
          sectionPath: chunk.sectionPath,
          sectionHeading: chunk.sectionHeading,
          contextKey: chunk.contextKey,
          content: chunk.content,
          contextNote: chunk.contextNote,
          contextualizedContent: chunk.contextualizedContent,
          contentHash: chunk.contentHash,
          termCount: indexTerms(chunk.contextualizedContent).length,
          tokenEstimate: chunk.tokenEstimate,
          language: input.document.language,
          entityIds: [...(input.document.entityIds ?? [])],
          sourceId: input.document.sourceId,
          sourceName: input.document.sourceName,
          authorityLevel: input.document.authorityLevel ?? 3,
          documentType: input.document.documentType,
          embeddingModel,
          embeddingRevision,
          embedding: vectors[index]!,
          injectionRisk: chunk.injectionRisk,
        }));

        await deps.writer.upsertDocument({
          artifactId: input.document.artifactId,
          documentId: input.document.documentId,
          title: input.document.title,
          sourceId: input.document.sourceId,
          sourceName: input.document.sourceName,
          documentType: input.document.documentType,
          language: input.document.language,
          authorityLevel: input.document.authorityLevel ?? 3,
          entityIds: [...(input.document.entityIds ?? [])],
          contentMarkdown: input.markdown,
          contentSha256: sha256Hex(input.markdown),
          metadata: input.document.metadata ?? {},
        });
        await deps.writer.replaceChunks(input.document.artifactId, chunks);

        const postings: TermPostingInput[] = [];
        for (const chunk of chunking.chunks) {
          const frequencies = termFrequency(indexTerms(chunk.contextualizedContent));
          for (const [term, tf] of frequencies) {
            postings.push({ chunkId: chunk.chunkId, term, tf });
          }
        }
        await deps.writer.replaceChunkTerms(
          chunks.map((chunk) => chunk.chunkId),
          postings,
        );
        chunkCount += chunks.length;
        documentCount += 1;
      }

      const prunedDocuments =
        options?.prune === false
          ? 0
          : await deps.writer.pruneDocuments(
              documents.map((document) => document.document.artifactId),
            );
      const stats = await deps.writer.readIndexStats(embeddingModel);
      await deps.writer.writeIndexMeta({
        embeddingModel,
        embeddingRevision,
        chunkCount: stats.chunkCount,
        averageDocumentLength: stats.averageDocumentLength,
        tokenizerVersion: LEXICAL_TOKENIZER_VERSION,
      });
      await deps.writer.analyze();

      return {
        documents: documentCount,
        chunks: chunkCount,
        prunedDocuments,
        embeddingModel,
        embeddingRevision,
        averageDocumentLength: stats.averageDocumentLength,
      };
    },
  };
}
