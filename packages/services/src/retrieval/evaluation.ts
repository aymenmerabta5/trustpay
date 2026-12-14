import "server-only";

import type { GraphEvaluationCase, GraphEvaluationReport } from "./contracts";

export interface EvaluationRunResult {
  readonly chunkIds: readonly string[];
  readonly abstained: boolean;
}

/**
 * Pure evaluation loop: the caller supplies how a question becomes ranked
 * chunk ids, so the metric math is testable without a database or a model.
 */
export async function evaluateRetrieval(
  cases: readonly GraphEvaluationCase[],
  run: (question: string) => Promise<EvaluationRunResult>,
  options: { readonly k?: number } = {},
): Promise<GraphEvaluationReport> {
  const k = options.k ?? 10;
  const perCase: GraphEvaluationReport["perCase"][number][] = [];
  let recallSum = 0;
  let recallCount = 0;
  let mrrSum = 0;
  let mrrCount = 0;
  let citationHits = 0;
  let citationCount = 0;
  let abstentionHits = 0;
  let abstentionCount = 0;

  for (const item of cases) {
    const result = await run(item.question);
    const returned = result.chunkIds.slice(0, k);
    const expected = item.expectedChunkIds ?? [];

    let recall = 0;
    if (expected.length > 0) {
      recall = expected.filter((id) => returned.includes(id)).length / expected.length;
      recallSum += recall;
      recallCount += 1;
      const firstHit = returned.findIndex((id) => expected.includes(id));
      mrrSum += firstHit === -1 ? 0 : 1 / (firstHit + 1);
      mrrCount += 1;
      citationCount += 1;
      if (firstHit !== -1 && firstHit < 3) citationHits += 1;
    }

    let abstentionOk = true;
    if (item.expectAbstention !== undefined) {
      abstentionOk = item.expectAbstention === result.abstained;
      abstentionCount += 1;
      if (abstentionOk) abstentionHits += 1;
    }

    perCase.push({
      id: item.id,
      recall,
      reciprocalRank:
        expected.length > 0
          ? (() => {
              const firstHit = returned.findIndex((id) => expected.includes(id));
              return firstHit === -1 ? 0 : 1 / (firstHit + 1);
            })()
          : 0,
      abstained: result.abstained,
      passed: abstentionOk && (expected.length === 0 || recall > 0),
    });
  }

  return {
    cases: cases.length,
    recallAtK: recallCount > 0 ? recallSum / recallCount : 0,
    mrr: mrrCount > 0 ? mrrSum / mrrCount : 0,
    citationHitRate: citationCount > 0 ? citationHits / citationCount : 0,
    abstentionAccuracy: abstentionCount > 0 ? abstentionHits / abstentionCount : 1,
    perCase,
  };
}
