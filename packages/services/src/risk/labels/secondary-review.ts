// Secondary-review quality control for C1 fraud dispositions.
//
// Double review: a deterministic sample of decided alerts is re-judged by a
// second analyst, and agreement between the two raters is reported with
// Cohen's kappa (Cohen, 1960) in addition to raw agreement. Kappa is used
// because raw agreement flatters a skewed queue: if 90% of dispositions are
// "legitimate", two raters agree 82% of the time by chance alone.
//
//   kappa = (p_observed - p_expected) / (1 - p_expected)
//
// with p_expected the agreement expected from each rater's marginal category
// distribution. A pair where one rater escalated and the other gave a final
// disposition is a partial agreement for display, but still counts as a
// disagreement for kappa (the categories differ).
//
// Sampling is hash-based (FNV-1a of `seed:queueId`) so the same seed selects
// the same items regardless of input order, and no RNG state is involved.
//
// Pure module: no DB, network or server-only imports.

export const DEFAULT_SECONDARY_REVIEW_RATE = 0.1;
export const DEFAULT_SECONDARY_REVIEW_SEED = "c1-secondary-review";

export interface ReviewableDisposition {
  queueId: string;
  disposition: string;
  source?: string | null;
  analystId?: string | null;
  decidedAt: Date | string;
  score?: number | null;
}

export interface SampleOptions {
  /** Fraction of eligible dispositions to sample, in [0, 1]. */
  rate?: number;
  seed?: string;
  /** Skip simulated dispositions (default true): they are not ground truth. */
  excludeSimulated?: boolean;
  /** Cap the returned sample size. */
  maxItems?: number;
}

function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function validateRate(rate: number): number {
  if (!Number.isFinite(rate) || rate < 0 || rate > 1) {
    throw new RangeError("sample rate must be a finite number in [0, 1]");
  }
  return rate;
}

/**
 * Deterministic sample of dispositions for a second review. Items are visited
 * in queue-id order, so the selection depends only on the set, the seed and
 * the rate - not on the caller's row order.
 */
export function sampleForSecondaryReview<T extends ReviewableDisposition>(
  items: readonly T[],
  options: SampleOptions = {},
): T[] {
  const rate = validateRate(options.rate ?? DEFAULT_SECONDARY_REVIEW_RATE);
  const seed = options.seed ?? DEFAULT_SECONDARY_REVIEW_SEED;
  const excludeSimulated = options.excludeSimulated ?? true;
  const maxItems =
    options.maxItems === undefined ? Number.POSITIVE_INFINITY : Math.max(0, options.maxItems);
  if (rate === 0 || maxItems === 0) return [];

  const ordered = [...items].sort((a, b) =>
    a.queueId < b.queueId ? -1 : a.queueId > b.queueId ? 1 : 0,
  );
  const selected: T[] = [];
  for (const item of ordered) {
    if (selected.length >= maxItems) break;
    if (excludeSimulated && item.source === "simulated") continue;
    if (!item.queueId.trim()) continue;
    const bucket = fnv1a(`${seed}:${item.queueId}`) / 2 ** 32;
    if (bucket < rate) selected.push(item);
  }
  return selected;
}

export type AgreementKind = "agree" | "partial" | "disagree";

export interface DoubleReview {
  queueId: string;
  firstDisposition: string;
  secondDisposition: string;
  reviewerId?: string | null;
  reviewedAt?: Date | string | null;
}

/**
 * Agreement between two raters: exact match agrees, escalation vs a final
 * disposition is partial (the escalation is not a negative), anything else is
 * a disagreement.
 */
export function doubleReviewAgreement(
  first: string,
  second: string,
): { agreed: boolean; kind: AgreementKind } {
  if (first === second) return { agreed: true, kind: "agree" };
  if (first === "escalated" || second === "escalated") {
    return { agreed: false, kind: "partial" };
  }
  return { agreed: false, kind: "disagree" };
}

export interface CohenKappaResult {
  kappa: number;
  observedAgreement: number;
  expectedAgreement: number;
  pairs: number;
  categories: string[];
  /** True when both raters used a single identical category (kappa undefined). */
  degenerate: boolean;
}

/**
 * Cohen's kappa for two raters over the same categorical items. Empty pairs
 * give `kappa: 0, degenerate: true`. When expected agreement is 1 (both raters
 * used one identical category) kappa is undefined; it is reported as 1 when
 * the raters agreed on everything and 0 otherwise, with `degenerate: true`.
 */
export function cohenKappa(pairs: readonly { raterA: string; raterB: string }[]): CohenKappaResult {
  const valid = pairs.filter(
    (pair) => pair.raterA.trim().length > 0 && pair.raterB.trim().length > 0,
  );
  const n = valid.length;
  if (n === 0) {
    return {
      kappa: 0,
      observedAgreement: 0,
      expectedAgreement: 0,
      pairs: 0,
      categories: [],
      degenerate: true,
    };
  }

  const countA = new Map<string, number>();
  const countB = new Map<string, number>();
  let agreed = 0;
  for (const pair of valid) {
    countA.set(pair.raterA, (countA.get(pair.raterA) ?? 0) + 1);
    countB.set(pair.raterB, (countB.get(pair.raterB) ?? 0) + 1);
    if (pair.raterA === pair.raterB) agreed += 1;
  }
  const categories = [...new Set([...countA.keys(), ...countB.keys()])].sort();
  const observedAgreement = agreed / n;
  let expectedAgreement = 0;
  for (const category of categories) {
    expectedAgreement += ((countA.get(category) ?? 0) / n) * ((countB.get(category) ?? 0) / n);
  }
  const degenerate = expectedAgreement >= 1 - 1e-12;
  const kappa = degenerate
    ? observedAgreement >= 1 - 1e-12
      ? 1
      : 0
    : (observedAgreement - expectedAgreement) / (1 - expectedAgreement);
  return { kappa, observedAgreement, expectedAgreement, pairs: n, categories, degenerate };
}

export interface SecondaryReviewMetrics extends CohenKappaResult {
  reviewed: number;
  agreed: number;
  partial: number;
  disagreed: number;
  /** agreed / reviewed; null when nothing was reviewed. */
  agreementRate: number | null;
}

/** Agreement metrics over recorded double reviews (pair order does not matter). */
export function secondaryReviewMetrics(
  reviews: readonly Pick<DoubleReview, "firstDisposition" | "secondDisposition">[],
): SecondaryReviewMetrics {
  let agreed = 0;
  let partial = 0;
  let disagreed = 0;
  for (const review of reviews) {
    const outcome = doubleReviewAgreement(review.firstDisposition, review.secondDisposition);
    if (outcome.kind === "agree") agreed += 1;
    else if (outcome.kind === "partial") partial += 1;
    else disagreed += 1;
  }
  const kappa = cohenKappa(
    reviews.map((review) => ({
      raterA: review.firstDisposition,
      raterB: review.secondDisposition,
    })),
  );
  return {
    ...kappa,
    reviewed: reviews.length,
    agreed,
    partial,
    disagreed,
    agreementRate: reviews.length > 0 ? agreed / reviews.length : null,
  };
}
