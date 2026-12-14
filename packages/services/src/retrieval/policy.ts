import type {
  NormalizedRetrievalRequest,
  RetrievalFilter,
  RetrievalLocale,
  RetrievalRequest,
  RetrievedChunk,
} from "./contracts";
import { RetrievalError } from "./errors";

export const RETRIEVAL_LIMITS = {
  minQueryChars: 2,
  maxQueryChars: 512,
  defaultLimit: 6,
  maxLimit: 12,
  denseCandidates: 50,
  lexicalCandidates: 50,
  graphCandidates: 30,
  fusionCandidates: 50,
  rerankCandidates: 50,
  rrfK: 60,
  maxQueryTerms: 32,
  maxFilterValues: 20,
  contextTokenBudget: 6_000,
  contextTokenCharsPerToken: 2.4,
  maxChunksPerArtifact: 3,
} as const;

const LOCALES: readonly RetrievalLocale[] = ["en", "fr", "ar"];

function normalizeFilterValues(values: readonly string[] | undefined): string[] | undefined {
  if (!values) return undefined;
  const normalized = [...new Set(values.map((value) => value.trim()).filter(Boolean))];
  if (normalized.length === 0) return undefined;
  if (normalized.length > RETRIEVAL_LIMITS.maxFilterValues) {
    throw new RetrievalError(
      "RETRIEVAL_INVALID_REQUEST",
      `at most ${RETRIEVAL_LIMITS.maxFilterValues} filter values are allowed`,
    );
  }
  return normalized.sort();
}

export function normalizeRetrievalFilter(filter: RetrievalFilter | undefined): RetrievalFilter {
  const normalized: RetrievalFilter = {
    artifactIds: normalizeFilterValues(filter?.artifactIds),
    entityIds: normalizeFilterValues(filter?.entityIds),
    languages: normalizeFilterValues(filter?.languages),
    documentTypes: normalizeFilterValues(filter?.documentTypes),
  };
  return Object.fromEntries(
    Object.entries(normalized).filter(([, value]) => value !== undefined),
  ) as RetrievalFilter;
}

export function normalizeRetrievalRequest(input: RetrievalRequest): NormalizedRetrievalRequest {
  const query = typeof input.query === "string" ? input.query.trim() : "";
  if (
    query.length < RETRIEVAL_LIMITS.minQueryChars ||
    query.length > RETRIEVAL_LIMITS.maxQueryChars
  ) {
    throw new RetrievalError(
      "RETRIEVAL_INVALID_REQUEST",
      `query must be ${RETRIEVAL_LIMITS.minQueryChars}-${RETRIEVAL_LIMITS.maxQueryChars} characters`,
    );
  }
  const requestedLimit = input.limit ?? RETRIEVAL_LIMITS.defaultLimit;
  if (!Number.isInteger(requestedLimit) || requestedLimit < 1) {
    throw new RetrievalError("RETRIEVAL_INVALID_REQUEST", "limit must be a positive integer");
  }
  const locale = input.locale ?? "en";
  if (!LOCALES.includes(locale)) {
    throw new RetrievalError("RETRIEVAL_INVALID_REQUEST", `unsupported locale: ${String(locale)}`);
  }
  return {
    query,
    limit: Math.min(requestedLimit, RETRIEVAL_LIMITS.maxLimit),
    filter: normalizeRetrievalFilter(input.filter),
    locale,
  };
}

export function estimateContextTokens(
  text: string,
  charsPerToken = RETRIEVAL_LIMITS.contextTokenCharsPerToken,
): number {
  return Math.ceil(text.length / charsPerToken);
}

export interface SelectionResult {
  readonly selected: readonly RetrievedChunk[];
  readonly droppedForInjection: number;
  readonly droppedForTokenBudget: number;
  readonly estimatedContextTokens: number;
}

/**
 * Final safety selection: never serve an injection-flagged chunk, cap how many
 * chunks one artifact can occupy, and stop at the token budget.
 */
export function selectChunks(input: {
  readonly candidates: readonly RetrievedChunk[];
  readonly limit: number;
  readonly tokenBudget?: number;
  readonly maxChunksPerArtifact?: number;
}): SelectionResult {
  const tokenBudget = input.tokenBudget ?? RETRIEVAL_LIMITS.contextTokenBudget;
  const maxPerArtifact = input.maxChunksPerArtifact ?? RETRIEVAL_LIMITS.maxChunksPerArtifact;
  const selected: RetrievedChunk[] = [];
  const perArtifact = new Map<string, number>();
  let droppedForInjection = 0;
  let droppedForTokenBudget = 0;
  let tokens = 0;

  for (const candidate of input.candidates) {
    if (selected.length >= input.limit) break;
    if (candidate.injectionRisk) {
      droppedForInjection += 1;
      continue;
    }
    const usedByArtifact = perArtifact.get(candidate.artifactId) ?? 0;
    if (usedByArtifact >= maxPerArtifact) continue;
    const cost = candidate.tokenEstimate;
    if (tokens + cost > tokenBudget) {
      droppedForTokenBudget += 1;
      continue;
    }
    selected.push(candidate);
    perArtifact.set(candidate.artifactId, usedByArtifact + 1);
    tokens += cost;
  }

  return {
    selected,
    droppedForInjection,
    droppedForTokenBudget,
    estimatedContextTokens: tokens,
  };
}
