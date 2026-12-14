/**
 * Rerank adapters.
 *
 * The reranker is optional by design: without one, the fused RRF order is
 * returned. Three modes are supported:
 * - `off`: no reranker at all.
 * - `heuristic`: a deterministic lexical/structural reranker (default).
 * - `http`: a TEI `/rerank` or Cohere-style `/v1/rerank` endpoint.
 */

import { foldText, indexTerms, queryTerms } from "@repo/modules/retrieval";
import { RetrievalError, type RerankPort } from "@repo/services/retrieval";
import type { RetrievalConfig } from "./config";

export function createHeuristicReranker(): RerankPort {
  return {
    model: "heuristic-lexical-v1",
    async rerank({ query, documents, topN }) {
      const terms = queryTerms(query);
      const foldedQuery = foldText(query);
      const querySet = new Set(terms);
      const results = documents.map((document, index) => {
        const tokens = indexTerms(document);
        const tokenSet = new Set(tokens);
        let overlap = 0;
        for (const term of querySet) if (tokenSet.has(term)) overlap += 1;
        const coverage = querySet.size > 0 ? overlap / querySet.size : 0;
        const exactPhrase =
          foldedQuery.length > 0 && foldText(document).includes(foldedQuery) ? 1 : 0;
        const firstLine = document.split("\n", 1)[0] ?? "";
        const headingHit = foldText(firstLine).includes(foldedQuery) ? 0.5 : 0;
        const prior = 1 / (1 + index);
        return { index, score: coverage * 3 + exactPhrase + headingHit + prior * 0.1 };
      });
      results.sort((left, right) => right.score - left.score || left.index - right.index);
      return results.slice(0, topN).map(({ index, score }) => ({ index, score }));
    },
  };
}

interface TeiRerankRow {
  index: number;
  score?: number;
  relevance_score?: number;
}

export function createHttpReranker(config: RetrievalConfig["reranker"]): RerankPort {
  if (!config.url) {
    throw new RetrievalError("RETRIEVAL_NOT_CONFIGURED", "reranker URL is not configured");
  }
  const url = config.url;
  return {
    model: config.model,
    async rerank({ query, documents, topN, signal }) {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (config.apiKey) headers.authorization = `Bearer ${config.apiKey}`;
      let response: Response;
      try {
        response = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify({ query, texts: documents, truncate: true }),
          signal: signal ?? AbortSignal.timeout(config.timeoutMs),
        });
      } catch (error) {
        throw new RetrievalError("RETRIEVAL_RERANK_FAILED", "rerank request failed", {
          cause: error,
        });
      }
      if (!response.ok) {
        const body = (await response.text().catch(() => "")).slice(0, 200);
        throw new RetrievalError(
          "RETRIEVAL_RERANK_FAILED",
          `rerank request failed: ${response.status} ${body}`,
        );
      }
      const json = (await response.json()) as TeiRerankRow[] | { results?: TeiRerankRow[] };
      const rows = Array.isArray(json) ? json : (json.results ?? []);
      return rows
        .filter(
          (row) => Number.isInteger(row.index) && row.index >= 0 && row.index < documents.length,
        )
        .map((row) => ({ index: row.index, score: row.score ?? row.relevance_score ?? 0 }))
        .sort((left, right) => right.score - left.score)
        .slice(0, topN);
    },
  };
}

export function createReranker(config: RetrievalConfig["reranker"]): RerankPort | null {
  if (config.mode === "off") return null;
  if (config.mode === "http" && config.url) return createHttpReranker(config);
  return createHeuristicReranker();
}
