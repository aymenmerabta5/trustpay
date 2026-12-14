// Leaf module: pure records shared by the service, its ports and the transport.

import type { GraphBatch, GraphCounts } from "@repo/modules/retrieval";

export type RetrievalLocale = "en" | "fr" | "ar";

export interface RetrievalFilter {
  readonly artifactIds?: readonly string[];
  readonly entityIds?: readonly string[];
  readonly languages?: readonly string[];
  readonly documentTypes?: readonly string[];
}

export interface RetrievalRequest {
  readonly query: string;
  readonly limit?: number;
  readonly filter?: RetrievalFilter;
  readonly locale?: RetrievalLocale;
}

export interface NormalizedRetrievalRequest {
  readonly query: string;
  readonly limit: number;
  readonly filter: RetrievalFilter;
  readonly locale: RetrievalLocale;
}

export interface RankedCandidate {
  readonly chunkId: string;
  readonly score: number;
  readonly rank: number;
}

export interface RetrievalCandidate {
  readonly chunkId: string;
  readonly chunkUid: string;
  readonly artifactId: string;
  readonly documentId: string;
  readonly title: string;
  readonly sectionCode: string;
  readonly sectionHeading: string;
  readonly sectionPath: readonly string[];
  readonly content: string;
  readonly contextNote: string;
  readonly language: string;
  readonly documentType: string;
  readonly sourceId: string;
  readonly sourceName: string;
  readonly authorityLevel: number;
  readonly entityIds: readonly string[];
  readonly tokenEstimate: number;
  readonly injectionRisk: boolean;
  readonly embeddingModel: string;
}

export interface Citation {
  readonly chunkId: string;
  readonly label: string;
}

export interface RetrievedChunk extends RetrievalCandidate {
  readonly citation: Citation;
  readonly scores: {
    readonly rrf: number;
    readonly dense?: number;
    readonly lexical?: number;
    readonly graph?: number;
    readonly rerank?: number;
  };
}

export interface RetrievalDiagnostics {
  readonly embeddingModel: string;
  readonly rerankerModel: string | null;
  readonly rerank: "applied" | "disabled" | "failed";
  readonly denseCandidates: number;
  readonly lexicalCandidates: number;
  readonly graph: "applied" | "disabled" | "failed";
  readonly graphBuildId: string | null;
  readonly graphCandidates: number;
  readonly fusedCandidates: number;
  readonly rerankedCandidates: number;
  readonly returnedChunks: number;
  readonly droppedForInjection: number;
  readonly droppedForTokenBudget: number;
  readonly estimatedContextTokens: number;
  readonly elapsedMs: number;
}

export interface RetrievalResult {
  readonly query: string;
  readonly locale: RetrievalLocale;
  readonly chunks: readonly RetrievedChunk[];
  readonly diagnostics: RetrievalDiagnostics;
}

export interface AnswerResult {
  readonly question: string;
  readonly answer: string;
  readonly citations: readonly string[];
  readonly abstained: boolean;
  readonly source: "model" | "extractive";
  readonly confidence: "low" | "medium" | "high";
  readonly passages: readonly RetrievedChunk[];
}

// ---------------------------------------------------------------------------
// Ingestion
// ---------------------------------------------------------------------------

export interface IngestDocumentInput {
  readonly document: {
    readonly artifactId: string;
    readonly documentId: string;
    readonly title: string;
    readonly sourceId: string;
    readonly sourceName: string;
    readonly documentType: string;
    readonly language: string;
    readonly authorityLevel?: number;
    readonly entityIds?: readonly string[];
    readonly metadata?: Readonly<Record<string, unknown>>;
  };
  readonly markdown: string;
}

export interface IngestReport {
  readonly documents: number;
  readonly chunks: number;
  readonly prunedDocuments: number;
  readonly embeddingModel: string;
  readonly embeddingRevision: string;
  readonly averageDocumentLength: number;
}

// ---------------------------------------------------------------------------
// Knowledge graph artifacts
// ---------------------------------------------------------------------------

export interface GraphArtifact {
  readonly schemaVersion: string;
  readonly buildId: string;
  readonly generatedAt: string;
  readonly batch: GraphBatch;
  readonly report: {
    readonly counts: GraphCounts;
    readonly entityCount: number;
    readonly documentCount: number;
    readonly mentionEdges: number;
    readonly evidenceNodes: number;
    readonly warnings: readonly { readonly code: string; readonly message: string }[];
  };
}

export interface GraphManifest {
  readonly schemaVersion: 1;
  readonly artifact: string;
  readonly artifactSha256: string;
  readonly buildId: string;
  readonly generatedAt: string;
  readonly counts: GraphCounts;
}

export interface GraphApplyPlan {
  readonly buildId: string;
  readonly applied: boolean;
  readonly nodes: number;
  readonly edges: number;
}

export interface GraphVerifyReport {
  readonly ok: boolean;
  readonly buildId: string;
  readonly expected: GraphCounts;
  readonly actual: GraphCounts | null;
  readonly lifecycleViolations: number;
  readonly mismatches: readonly string[];
  readonly coverageWarnings: readonly string[];
}

export interface GraphEvaluationCase {
  readonly id: string;
  readonly question: string;
  readonly expectedChunkIds?: readonly string[];
  readonly expectedEntityIds?: readonly string[];
  readonly expectAbstention?: boolean;
}

export interface GraphEvaluationReport {
  readonly cases: number;
  readonly recallAtK: number;
  readonly mrr: number;
  readonly citationHitRate: number;
  readonly abstentionAccuracy: number;
  readonly perCase: readonly {
    readonly id: string;
    readonly recall: number;
    readonly reciprocalRank: number;
    readonly abstained: boolean;
    readonly passed: boolean;
  }[];
}
