// Inward-facing ports. Adapters (Postgres, Neo4j, HTTP model servers) live in
// `packages/api/src/adapters/retrieval`; this package never imports them.

import type { GraphBatch, GraphCounts } from "@repo/modules/retrieval";
import type {
  AnswerResult,
  GraphApplyPlan,
  GraphArtifact,
  GraphManifest,
  GraphVerifyReport,
  IngestDocumentInput,
  IngestReport,
  RankedCandidate,
  RetrievalCandidate,
  RetrievalFilter,
  RetrievalLocale,
  RetrievalRequest,
  RetrievalResult,
  RetrievedChunk,
} from "./contracts";

export interface EmbeddingPort {
  readonly model: string;
  readonly revision: string;
  readonly dimensions: number;
  embedQuery(text: string, signal?: AbortSignal): Promise<number[]>;
  embedDocuments(texts: readonly string[], signal?: AbortSignal): Promise<number[][]>;
}

export interface DenseSearchInput {
  readonly embedding: readonly number[];
  readonly model: string;
  /** Embedding revision of the query vector; chunks from other revisions must not be compared. */
  readonly revision: string;
  readonly limit: number;
  readonly filter: RetrievalFilter;
}

export interface LexicalSearchInput {
  readonly terms: readonly string[];
  readonly model: string;
  readonly limit: number;
  readonly filter: RetrievalFilter;
}

export interface RetrievalIndexPort {
  denseSearch(input: DenseSearchInput): Promise<RankedCandidate[]>;
  lexicalSearch(input: LexicalSearchInput): Promise<RankedCandidate[]>;
  loadCandidates(chunkIds: readonly string[]): Promise<RetrievalCandidate[]>;
}

export interface GraphRetrievalInput {
  readonly query: string;
  readonly terms: readonly string[];
  readonly limit: number;
  readonly filter: RetrievalFilter;
}

export interface GraphRetrievalOutcome {
  readonly candidates: readonly RankedCandidate[];
  readonly buildId: string | null;
}

export interface GraphRetrievalPort {
  search(input: GraphRetrievalInput): Promise<GraphRetrievalOutcome>;
}

export interface RerankInput {
  readonly query: string;
  readonly documents: readonly string[];
  readonly topN: number;
  readonly signal?: AbortSignal;
}

export interface RerankResult {
  /** Zero-based index into `RerankInput.documents`. */
  readonly index: number;
  readonly score: number;
}

export interface RerankPort {
  readonly model: string;
  rerank(input: RerankInput): Promise<RerankResult[]>;
}

export interface AnswerInput {
  readonly question: string;
  readonly locale: RetrievalLocale;
  readonly passages: readonly RetrievedChunk[];
}

export interface AnswerPort {
  readonly model: string;
  answer(input: AnswerInput): Promise<Omit<AnswerResult, "passages" | "question"> | null>;
}

export interface RetrievalLogger {
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
}

export interface RetrievalServiceDependencies {
  readonly embedding: EmbeddingPort;
  readonly index: RetrievalIndexPort;
  readonly graph?: GraphRetrievalPort;
  readonly reranker?: RerankPort;
  readonly answerer?: AnswerPort;
  readonly requireRerank?: boolean;
  readonly now?: () => Date;
  readonly logger?: RetrievalLogger;
}

export interface RetrievalService {
  search(request: RetrievalRequest, options?: { signal?: AbortSignal }): Promise<RetrievalResult>;
  ask(request: RetrievalRequest, options?: { signal?: AbortSignal }): Promise<AnswerResult>;
}

// ---------------------------------------------------------------------------
// Ingestion ports
// ---------------------------------------------------------------------------

export interface DocumentRecordInput {
  readonly artifactId: string;
  readonly documentId: string;
  readonly title: string;
  readonly sourceId: string;
  readonly sourceName: string;
  readonly documentType: string;
  readonly language: string;
  readonly authorityLevel: number;
  readonly entityIds: readonly string[];
  readonly contentMarkdown: string;
  readonly contentSha256: string;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export interface ChunkRecordInput {
  readonly chunkId: string;
  readonly chunkUid: string;
  readonly documentUid: string;
  readonly artifactId: string;
  readonly ordinal: number;
  readonly sectionCode: string;
  readonly sectionPath: readonly string[];
  readonly sectionHeading: string;
  readonly contextKey: string;
  readonly content: string;
  readonly contextNote: string;
  readonly contextualizedContent: string;
  readonly contentHash: string;
  readonly termCount: number;
  readonly tokenEstimate: number;
  readonly language: string;
  readonly entityIds: readonly string[];
  readonly sourceId: string;
  readonly sourceName: string;
  readonly authorityLevel: number;
  readonly documentType: string;
  readonly embeddingModel: string;
  readonly embeddingRevision: string;
  readonly embedding: readonly number[];
  readonly injectionRisk: boolean;
}

export interface TermPostingInput {
  readonly chunkId: string;
  readonly term: string;
  readonly tf: number;
}

export interface IndexMetaInput {
  readonly embeddingModel: string;
  readonly embeddingRevision: string;
  readonly chunkCount: number;
  readonly averageDocumentLength: number;
  readonly tokenizerVersion: string;
}

export interface RetrievalIndexWriterPort {
  upsertDocument(record: DocumentRecordInput): Promise<void>;
  replaceChunks(artifactId: string, chunks: readonly ChunkRecordInput[]): Promise<void>;
  replaceChunkTerms(
    chunkIds: readonly string[],
    postings: readonly TermPostingInput[],
  ): Promise<void>;
  writeIndexMeta(meta: IndexMetaInput): Promise<void>;
  /** Corpus stats for BM25; pass the active embedding model to exclude other indexes. */
  readIndexStats(model?: string): Promise<{ chunkCount: number; averageDocumentLength: number }>;
  pruneDocuments(keepArtifactIds: readonly string[]): Promise<number>;
  analyze(): Promise<void>;
}

export interface IngestServiceDependencies {
  readonly embedding: EmbeddingPort;
  readonly writer: RetrievalIndexWriterPort;
  readonly targetTokens?: number;
  readonly maxTokens?: number;
  readonly overlapTokens?: number;
  readonly contextNotes?: ReadonlyMap<string, string>;
  readonly now?: () => Date;
}

export interface IngestService {
  ingest(
    documents: readonly IngestDocumentInput[],
    options?: { prune?: boolean },
  ): Promise<IngestReport>;
}

// ---------------------------------------------------------------------------
// Knowledge graph ports
// ---------------------------------------------------------------------------

export interface GraphCorpusPort {
  listDocumentsWithChunks(): Promise<
    readonly {
      readonly artifactId: string;
      readonly documentId: string;
      readonly title: string;
      readonly sourceId: string;
      readonly sourceName: string;
      readonly documentType: string;
      readonly language: string;
      readonly authorityLevel: number;
      readonly entityIds: readonly string[];
      readonly chunks: readonly {
        readonly chunkId: string;
        readonly chunkUid: string;
        readonly sectionCode: string;
        readonly content: string;
      }[];
    }[]
  >;
}

export interface GraphSeedPort {
  load(): Promise<{
    readonly entities: readonly {
      readonly id: string;
      readonly label: string;
      readonly name: string;
      readonly aliases?: readonly string[];
      readonly properties?: Readonly<
        Record<string, string | number | boolean | readonly string[] | readonly number[]>
      >;
    }[];
    readonly relationships: readonly {
      readonly type: string;
      readonly from: string;
      readonly to: string;
      readonly key?: string;
    }[];
    readonly sources?: readonly {
      readonly sourceId: string;
      readonly name: string;
      readonly authorityLevel: number;
    }[];
  }>;
}

export interface GraphStorePort {
  ensureSchema(): Promise<void>;
  applyBatch(batch: GraphBatch, buildId: string): Promise<{ nodes: number; edges: number }>;
  deleteOtherBuilds(buildId: string): Promise<void>;
  readBuildCounts(buildId: string): Promise<GraphCounts | null>;
  readLifecycleViolations(buildId: string): Promise<number>;
  isAvailable(): Promise<boolean>;
}

export interface GraphArtifactPort {
  writeArtifact(artifact: GraphArtifact): Promise<void>;
  writeManifest(manifest: GraphManifest): Promise<void>;
  readArtifact(): Promise<GraphArtifact>;
  readManifest(): Promise<GraphManifest>;
  exists(): Promise<boolean>;
  readRawArtifact(): Promise<string>;
}

export interface KnowledgeGraphServiceDependencies {
  readonly corpus: GraphCorpusPort;
  readonly seed: GraphSeedPort;
  readonly store: GraphStorePort;
  readonly artifacts: GraphArtifactPort;
  readonly now?: () => Date;
}

export interface KnowledgeGraphService {
  build(): Promise<{ artifact: GraphArtifact; manifest: GraphManifest }>;
  apply(options?: { apply?: boolean }): Promise<GraphApplyPlan>;
  verify(): Promise<GraphVerifyReport>;
}
