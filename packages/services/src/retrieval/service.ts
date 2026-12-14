import "server-only";

import { foldText, fuseRankedLists, queryTerms, type RankedList } from "@repo/modules/retrieval";
import type {
  AnswerResult,
  Citation,
  RankedCandidate,
  RetrievalRequest,
  RetrievalResult,
  RetrievedChunk,
} from "./contracts";
import { RetrievalError } from "./errors";
import { RETRIEVAL_LIMITS, normalizeRetrievalRequest, selectChunks } from "./policy";
import type { RetrievalService, RetrievalServiceDependencies } from "./ports";

interface GraphArmOutcome {
  readonly status: "applied" | "disabled" | "failed";
  readonly candidates: readonly RankedCandidate[];
  readonly buildId: string | null;
}

function citationOf(chunk: { title: string; sectionHeading: string; chunkId: string }): Citation {
  return {
    chunkId: chunk.chunkId,
    label: `${chunk.title} › ${chunk.sectionHeading} (${chunk.chunkId})`,
  };
}

function rerankText(chunk: RetrievedChunk): string {
  return `${chunk.title}\n${chunk.sectionHeading}\n${chunk.content}`;
}

export function createRetrievalService(deps: RetrievalServiceDependencies): RetrievalService {
  const now = deps.now ?? (() => new Date());
  const requireRerank = deps.requireRerank ?? false;
  if (requireRerank && !deps.reranker) {
    throw new RetrievalError(
      "RETRIEVAL_NOT_CONFIGURED",
      "retrieval is configured to require a reranker but none is available",
    );
  }

  async function search(
    request: RetrievalRequest,
    options?: { signal?: AbortSignal },
  ): Promise<RetrievalResult> {
    const startedAt = now().getTime();
    const normalized = normalizeRetrievalRequest(request);
    const terms = queryTerms(normalized.query, RETRIEVAL_LIMITS.maxQueryTerms);

    // Start the graph arm before embedding so it overlaps the model call.
    const graphPromise: Promise<GraphArmOutcome> = deps.graph
      ? deps.graph
          .search({
            query: normalized.query,
            terms,
            limit: RETRIEVAL_LIMITS.graphCandidates,
            filter: normalized.filter,
          })
          .then((outcome) => ({
            status: "applied" as const,
            candidates: outcome.candidates,
            buildId: outcome.buildId,
          }))
          .catch((error: unknown) => {
            deps.logger?.warn("retrieval graph arm failed; falling back to hybrid", {
              error: error instanceof Error ? error.message : String(error),
            });
            return { status: "failed" as const, candidates: [], buildId: null };
          })
      : Promise.resolve({ status: "disabled" as const, candidates: [], buildId: null });

    let embedding: number[];
    try {
      embedding = await deps.embedding.embedQuery(normalized.query, options?.signal);
    } catch (error) {
      if (error instanceof RetrievalError) throw error;
      throw new RetrievalError("RETRIEVAL_EMBEDDING_FAILED", "query embedding failed", {
        cause: error,
      });
    }

    const [dense, lexical, graph] = await Promise.all([
      deps.index.denseSearch({
        embedding,
        model: deps.embedding.model,
        revision: deps.embedding.revision,
        limit: RETRIEVAL_LIMITS.denseCandidates,
        filter: normalized.filter,
      }),
      deps.index.lexicalSearch({
        terms,
        model: deps.embedding.model,
        limit: RETRIEVAL_LIMITS.lexicalCandidates,
        filter: normalized.filter,
      }),
      graphPromise,
    ]);

    const lists: RankedList[] = [
      {
        arm: "dense",
        candidates: dense.map((candidate) => ({
          id: candidate.chunkId,
          score: candidate.score,
          rank: candidate.rank,
        })),
      },
      {
        arm: "lexical",
        candidates: lexical.map((candidate) => ({
          id: candidate.chunkId,
          score: candidate.score,
          rank: candidate.rank,
        })),
      },
    ];
    if (graph.candidates.length > 0) {
      lists.push({
        arm: "graph",
        candidates: graph.candidates.map((candidate) => ({
          id: candidate.chunkId,
          score: candidate.score,
          rank: candidate.rank,
        })),
      });
    }

    const fused = fuseRankedLists(lists, {
      k: RETRIEVAL_LIMITS.rrfK,
      limit: RETRIEVAL_LIMITS.fusionCandidates,
    });
    const loaded = await deps.index.loadCandidates(fused.map((candidate) => candidate.id));
    const byId = new Map(loaded.map((candidate) => [candidate.chunkId, candidate]));

    let assembled: RetrievedChunk[] = fused.flatMap((fusedCandidate) => {
      const candidate = byId.get(fusedCandidate.id);
      if (!candidate) return [];
      const scores: Record<string, number> = { rrf: fusedCandidate.rrfScore };
      for (const contribution of fusedCandidate.contributions) {
        const arm = contribution.arm;
        scores[arm] = Math.max(scores[arm] ?? Number.NEGATIVE_INFINITY, contribution.score);
      }
      return [
        {
          ...candidate,
          citation: citationOf(candidate),
          scores: scores as RetrievedChunk["scores"],
        },
      ];
    });

    let rerankStatus: RetrievalResult["diagnostics"]["rerank"] = deps.reranker
      ? "applied"
      : "disabled";
    if (deps.reranker && assembled.length > 0) {
      try {
        const results = await deps.reranker.rerank({
          query: normalized.query,
          documents: assembled.map(rerankText),
          topN: RETRIEVAL_LIMITS.rerankCandidates,
          signal: options?.signal,
        });
        const scores = new Map(
          results
            .filter((result) => result.index >= 0 && result.index < assembled.length)
            .map((result) => [result.index, result.score]),
        );
        const withScores = assembled.map((chunk, index) => ({
          chunk,
          index,
          score: scores.get(index),
        }));
        withScores.sort((left, right) => {
          const leftScore = left.score ?? Number.NEGATIVE_INFINITY;
          const rightScore = right.score ?? Number.NEGATIVE_INFINITY;
          return rightScore - leftScore || left.index - right.index;
        });
        assembled = withScores.map(({ chunk, score }) =>
          score === undefined ? chunk : { ...chunk, scores: { ...chunk.scores, rerank: score } },
        );
      } catch (error) {
        if (requireRerank) {
          throw new RetrievalError("RETRIEVAL_RERANK_FAILED", "retrieval reranker failed", {
            cause: error,
          });
        }
        deps.logger?.warn("retrieval reranker failed; returning fusion order", {
          error: error instanceof Error ? error.message : String(error),
        });
        rerankStatus = "failed";
      }
    }

    const selection = selectChunks({ candidates: assembled, limit: normalized.limit });
    const elapsedMs = now().getTime() - startedAt;

    return {
      query: normalized.query,
      locale: normalized.locale,
      chunks: selection.selected,
      diagnostics: {
        embeddingModel: deps.embedding.model,
        rerankerModel: deps.reranker?.model ?? null,
        rerank: rerankStatus,
        denseCandidates: dense.length,
        lexicalCandidates: lexical.length,
        graph: graph.status,
        graphBuildId: graph.buildId,
        graphCandidates: graph.candidates.length,
        fusedCandidates: fused.length,
        rerankedCandidates: deps.reranker && rerankStatus === "applied" ? assembled.length : 0,
        returnedChunks: selection.selected.length,
        droppedForInjection: selection.droppedForInjection,
        droppedForTokenBudget: selection.droppedForTokenBudget,
        estimatedContextTokens: selection.estimatedContextTokens,
        elapsedMs,
      },
    };
  }

  function extractiveAnswer(question: string, result: RetrievalResult): AnswerResult {
    if (result.chunks.length === 0) {
      return {
        question,
        answer: "I could not find an answer to that in the TrustPay knowledge base.",
        citations: [],
        abstained: true,
        source: "extractive",
        confidence: "low",
        passages: [],
      };
    }
    const questionTerms = new Set(queryTerms(question));
    const bestSentence = (content: string): string | null => {
      const sentences = content
        .split(/\r?\n/)
        .flatMap((line) => (line.trim().startsWith("#") ? [] : line.split(/(?<=[.!?])\s+/)))
        .map((sentence) => sentence.replace(/^[-*]\s+/, "").trim())
        .filter((sentence) => sentence.length >= 20);
      let best: { sentence: string; score: number } | null = null;
      for (const sentence of sentences) {
        const folded = foldText(sentence);
        let score = 0;
        for (const term of questionTerms) if (folded.includes(term)) score += 1;
        if (!best || score > best.score) best = { sentence, score };
      }
      return best?.sentence ?? null;
    };
    const passages = result.chunks.slice(0, 3);
    const lines = passages.map((chunk) => {
      const sentence = bestSentence(chunk.content) ?? chunk.sectionHeading;
      const bounded = sentence.length > 260 ? `${sentence.slice(0, 257)}...` : sentence;
      return `- ${bounded} [${chunk.chunkId}]`;
    });
    return {
      question,
      answer: lines.join("\n"),
      citations: passages.map((chunk) => chunk.chunkId),
      abstained: false,
      source: "extractive",
      confidence: passages.length >= 2 ? "medium" : "low",
      passages,
    };
  }

  async function ask(
    request: RetrievalRequest,
    options?: { signal?: AbortSignal },
  ): Promise<AnswerResult> {
    const result = await search(request, options);
    if (deps.answerer && result.chunks.length > 0) {
      try {
        const answer = await deps.answerer.answer({
          question: request.query,
          locale: result.locale,
          passages: result.chunks,
        });
        if (answer) {
          const allowed = new Set(result.chunks.map((chunk) => chunk.chunkId));
          const citations = answer.citations.filter((citation) => allowed.has(citation));
          if (answer.abstained || citations.length > 0) {
            return {
              ...answer,
              question: request.query,
              citations,
              passages: result.chunks,
            };
          }
        }
      } catch (error) {
        deps.logger?.warn("retrieval answer model failed; using extractive answer", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return extractiveAnswer(request.query, result);
  }

  return { search, ask };
}
