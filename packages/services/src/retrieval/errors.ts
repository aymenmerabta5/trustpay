// Leaf module: no `server-only` import (same pattern as risk/errors.ts).

export const RETRIEVAL_ERROR_CODES = [
  "RETRIEVAL_INVALID_REQUEST",
  "RETRIEVAL_NOT_CONFIGURED",
  "RETRIEVAL_INDEX_EMPTY",
  "RETRIEVAL_INDEX_FAILED",
  "RETRIEVAL_EMBEDDING_FAILED",
  "RETRIEVAL_RERANK_FAILED",
  "RETRIEVAL_GRAPH_UNAVAILABLE",
  "RETRIEVAL_GRAPH_FAILED",
  "RETRIEVAL_ARTIFACT_INVALID",
  "RETRIEVAL_GENERATION_FAILED",
  "RETRIEVAL_PERSISTENCE_FAILED",
] as const;

export type RetrievalErrorCode = (typeof RETRIEVAL_ERROR_CODES)[number];

export class RetrievalError<TCode extends RetrievalErrorCode = RetrievalErrorCode> extends Error {
  readonly code: TCode;
  readonly meta?: Record<string, unknown>;

  constructor(
    code: TCode,
    message: string,
    options?: { cause?: unknown; meta?: Record<string, unknown> },
  ) {
    super(message);
    this.name = "RetrievalError";
    this.code = code;
    if (options?.cause !== undefined) this.cause = options.cause;
    if (options?.meta !== undefined) this.meta = options.meta;
  }
}

export function isRetrievalError(error: unknown): error is RetrievalError {
  return error instanceof RetrievalError;
}
