/**
 * Reciprocal Rank Fusion over independent retrieval arms.
 *
 * RRF combines rank positions, not raw scores, so a cosine arm and a BM25 arm
 * do not need comparable score scales. The graph arm is just a third list.
 *
 *   RRF(d) = Σ_l w_l · v_l / (k + rank_l(d))
 */

export type RetrievalArm = "dense" | "lexical" | "graph";

export interface RankedCandidate {
  readonly id: string;
  readonly score: number;
  /** 1-based position inside its own arm list. */
  readonly rank: number;
}

export interface RankedList {
  readonly arm: RetrievalArm;
  readonly candidates: readonly RankedCandidate[];
  /** Arm weight, default 1. */
  readonly weight?: number;
  /** Query-variant weight, default 1. */
  readonly variantWeight?: number;
  readonly variantIndex?: number;
}

export interface ArmContribution {
  readonly arm: RetrievalArm;
  readonly rank: number;
  readonly score: number;
  readonly weight: number;
  readonly variantIndex: number;
}

export interface FusedCandidate {
  readonly id: string;
  readonly rrfScore: number;
  readonly bestRank: number;
  readonly contributions: readonly ArmContribution[];
}

export interface FusionOptions {
  readonly k?: number;
  readonly limit?: number;
}

export const RRF_K = 60;

const ARM_PRIORITY: Record<RetrievalArm, number> = { graph: 0, dense: 1, lexical: 2 };

export function fuseRankedLists(
  lists: readonly RankedList[],
  options: FusionOptions = {},
): FusedCandidate[] {
  const k = options.k ?? RRF_K;
  if (!Number.isFinite(k) || k < 1) throw new Error("RRF k must be >= 1");

  const fused = new Map<string, { rrfScore: number; contributions: ArmContribution[] }>();

  for (const list of lists) {
    const weight = list.weight ?? 1;
    const variantWeight = list.variantWeight ?? 1;
    const variantIndex = list.variantIndex ?? 0;
    list.candidates.forEach((candidate, index) => {
      const rank = candidate.rank > 0 ? candidate.rank : index + 1;
      const contribution = (weight * variantWeight) / (k + rank);
      const entry = fused.get(candidate.id) ?? { rrfScore: 0, contributions: [] };
      entry.rrfScore += contribution;
      entry.contributions.push({
        arm: list.arm,
        rank,
        score: candidate.score,
        weight,
        variantIndex,
      });
      fused.set(candidate.id, entry);
    });
  }

  const result: FusedCandidate[] = [...fused.entries()].map(([id, entry]) => {
    const best = entry.contributions.reduce((min, c) => Math.min(min, c.rank), Infinity);
    return {
      id,
      rrfScore: entry.rrfScore,
      bestRank: best,
      contributions: [...entry.contributions].sort(
        (a, b) =>
          ARM_PRIORITY[a.arm] - ARM_PRIORITY[b.arm] ||
          a.variantIndex - b.variantIndex ||
          a.rank - b.rank,
      ),
    };
  });

  result.sort(
    (a, b) => b.rrfScore - a.rrfScore || a.bestRank - b.bestRank || a.id.localeCompare(b.id),
  );

  return options.limit === undefined ? result : result.slice(0, options.limit);
}
