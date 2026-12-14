/**
 * Embedding adapters.
 *
 * - `http` speaks the OpenAI `/v1/embeddings` shape (AI Gateway, TEI's OpenAI
 *   front, any compatible server) or TEI's native `/embed`.
 * - `local` is a deterministic hashed n-gram embedder so the whole pipeline
 *   still runs offline. It is a lexical fallback, not a semantic model.
 *
 * Every vector is L2-normalized here, which is what lets the Postgres adapter
 * use a plain dot product as cosine similarity.
 */

import { indexTerms } from "@repo/modules/retrieval";
import { RetrievalError, type EmbeddingPort } from "@repo/services/retrieval";
import type { RetrievalConfig } from "./config";

const LOCAL_REVISION = "local-hash-v1";

export function l2Normalize(vector: readonly number[]): number[] {
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (norm === 0) return [...vector];
  return vector.map((value) => value / norm);
}

function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function createLocalEmbeddingAdapter(dimensions = 384): EmbeddingPort {
  const embed = (text: string): number[] => {
    const vector = Array.from({ length: dimensions }, () => 0);
    const tokens = indexTerms(text);
    for (let index = 0; index < tokens.length; index += 1) {
      const grams = [tokens[index]!];
      if (index + 1 < tokens.length) grams.push(`${tokens[index]}_${tokens[index + 1]}`);
      for (const gram of grams) {
        const hash = fnv1a(gram);
        const position = hash % dimensions;
        const sign = ((hash >>> 16) & 1) === 0 ? 1 : -1;
        vector[position] += sign;
      }
    }
    return l2Normalize(vector);
  };
  return {
    model: `local-hash-${dimensions}`,
    revision: LOCAL_REVISION,
    dimensions,
    async embedQuery(text) {
      return embed(text);
    },
    async embedDocuments(texts) {
      return texts.map(embed);
    },
  };
}

function joinUrl(base: string, suffix: string): string {
  return `${base.replace(/\/+$/, "")}${suffix}`;
}

interface EmbeddingResponse {
  data?: { index?: number; embedding: number[] }[];
  embeddings?: number[][];
}

export function createHttpEmbeddingAdapter(config: RetrievalConfig["embedding"]): EmbeddingPort {
  if (!config.url) {
    throw new RetrievalError("RETRIEVAL_NOT_CONFIGURED", "embedding URL is not configured");
  }
  const url = config.url;
  const tei = config.mode === "tei";
  const endpoint = tei
    ? joinUrl(url, "/embed")
    : joinUrl(url, url.endsWith("/v1") ? "/embeddings" : "/v1/embeddings");
  const dimensions = config.dimensions ?? (tei ? 1024 : 1536);

  async function request(texts: readonly string[]): Promise<number[][]> {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (config.apiKey) headers.authorization = `Bearer ${config.apiKey}`;
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(
          tei
            ? { inputs: texts, truncate: true }
            : {
                model: config.model,
                input: texts,
                encoding_format: "float",
              },
        ),
        signal: AbortSignal.timeout(config.timeoutMs),
      });
    } catch (error) {
      throw new RetrievalError("RETRIEVAL_EMBEDDING_FAILED", "embedding request failed", {
        cause: error,
      });
    }
    if (!response.ok) {
      const body = (await response.text().catch(() => "")).slice(0, 200);
      throw new RetrievalError(
        "RETRIEVAL_EMBEDDING_FAILED",
        `embedding request failed: ${response.status} ${body}`,
      );
    }
    const json = (await response.json()) as EmbeddingResponse | number[][];
    const vectors = Array.isArray(json)
      ? json
      : tei
        ? (json.embeddings ?? [])
        : [...(json.data ?? [])]
            .sort((left, right) => (left.index ?? 0) - (right.index ?? 0))
            .map((item) => item.embedding);
    if (vectors.length !== texts.length) {
      throw new RetrievalError(
        "RETRIEVAL_EMBEDDING_FAILED",
        `embedder returned ${vectors.length} vectors for ${texts.length} inputs`,
      );
    }
    for (const vector of vectors) {
      if (
        !Array.isArray(vector) ||
        vector.length !== dimensions ||
        vector.some((value) => !Number.isFinite(value))
      ) {
        throw new RetrievalError(
          "RETRIEVAL_EMBEDDING_FAILED",
          `embedder returned an invalid vector (expected ${dimensions} finite numbers)`,
        );
      }
    }
    return vectors.map(l2Normalize);
  }

  return {
    model: config.model,
    revision: config.revision,
    dimensions,
    async embedQuery(text) {
      const [vector] = await request([text]);
      return vector!;
    },
    async embedDocuments(texts) {
      const vectors: number[][] = [];
      for (let start = 0; start < texts.length; start += config.batchSize) {
        const batch = texts.slice(start, start + config.batchSize);
        vectors.push(...(await request(batch)));
      }
      return vectors;
    },
  };
}

export function createEmbeddingAdapter(config: RetrievalConfig["embedding"]): EmbeddingPort {
  if (config.mode === "local" || !config.url) return createLocalEmbeddingAdapter(384);
  return createHttpEmbeddingAdapter(config);
}
