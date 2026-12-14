/**
 * Okapi BM25 scoring.
 *
 * The SQL adapter aggregates the same formula in Postgres; this module is the
 * single source of truth for the math and is what the in-memory adapter and
 * the tests exercise.
 */

export const BM25_K1 = 1.2;
export const BM25_B = 0.75;

export interface Bm25Stats {
  readonly documentCount: number;
  readonly averageDocumentLength: number;
  readonly k1?: number;
  readonly b?: number;
}

export function bm25Idf(documentFrequency: number, documentCount: number): number {
  return Math.log(1 + (documentCount - documentFrequency + 0.5) / (documentFrequency + 0.5));
}

export function bm25TermScore(input: {
  readonly termFrequency: number;
  readonly documentLength: number;
  readonly averageDocumentLength: number;
  readonly idf: number;
  readonly k1?: number;
  readonly b?: number;
}): number {
  const k1 = input.k1 ?? BM25_K1;
  const b = input.b ?? BM25_B;
  const { termFrequency: tf, documentLength, averageDocumentLength, idf } = input;
  if (tf <= 0 || idf <= 0) return 0;
  const lengthNorm = averageDocumentLength > 0 ? documentLength / averageDocumentLength : 1;
  return (idf * (tf * (k1 + 1))) / (tf + k1 * (1 - b + b * lengthNorm));
}

export function scoreBm25(input: {
  readonly queryTerms: readonly string[];
  readonly termFrequencies: ReadonlyMap<string, number>;
  readonly documentLength: number;
  readonly documentFrequency: ReadonlyMap<string, number>;
  readonly stats: Bm25Stats;
}): number {
  const { queryTerms, termFrequencies, documentLength, documentFrequency, stats } = input;
  let score = 0;
  for (const term of queryTerms) {
    const tf = termFrequencies.get(term) ?? 0;
    if (tf === 0) continue;
    const df = documentFrequency.get(term) ?? 0;
    score += bm25TermScore({
      termFrequency: tf,
      documentLength,
      averageDocumentLength: stats.averageDocumentLength,
      idf: bm25Idf(df, stats.documentCount),
      k1: stats.k1,
      b: stats.b,
    });
  }
  return score;
}
