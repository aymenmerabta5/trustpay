// Pure metrics math for the C1 analyst queue.
//
// Follows tooling/data_collecting/data/docs/ANALYST_QUEUE.md §7-8:
//   - `escalated` is a third outcome, never a negative class;
//   - simulated dispositions are reported separately and never counted as
//     ground truth;
//   - precision at the review budget is confirmed / (confirmed + legitimate).

export interface DispositionTally {
  confirmedFraud: number;
  legitimate: number;
  escalated: number;
}

/** One grouped row from `analyst_queue` (disposition x source). */
export interface DispositionRow {
  disposition: string | null;
  source: string | null;
  total: number;
}

export interface DispositionSummary {
  /** Human analyst outcomes only. */
  human: DispositionTally;
  /** Clearly-labelled simulated outcomes. */
  simulated: DispositionTally;
  /** Legit payments incorrectly flagged, as far as humans have decided. */
  falseAlarms: number;
  /** confirmed_fraud / (confirmed_fraud + legitimate); escalated is excluded. */
  precisionAtReview: number | null;
  /** confirmed_fraud / (confirmed_fraud + legitimate + escalated). */
  confirmationRate: number | null;
  /** legitimate / (confirmed_fraud + legitimate). */
  falsePositiveRate: number | null;
}

function emptyTally(): DispositionTally {
  return { confirmedFraud: 0, legitimate: 0, escalated: 0 };
}

function addDisposition(tally: DispositionTally, disposition: string, total: number): void {
  if (disposition === "confirmed_fraud") tally.confirmedFraud += total;
  else if (disposition === "legitimate") tally.legitimate += total;
  else if (disposition === "escalated") tally.escalated += total;
}

function ratio(numerator: number, denominator: number): number | null {
  return denominator > 0 ? numerator / denominator : null;
}

/**
 * Split grouped dispositions into human/simulated tallies and derive the
 * review metrics. Rows with any other source (e.g. `imported_external`) are
 * neither human ground truth nor simulated and are ignored.
 */
export function summarizeDispositions(rows: readonly DispositionRow[]): DispositionSummary {
  const human = emptyTally();
  const simulated = emptyTally();
  for (const row of rows) {
    if (!row.disposition || !Number.isFinite(row.total) || row.total <= 0) continue;
    if (row.source === "analyst") addDisposition(human, row.disposition, row.total);
    else if (row.source === "simulated") addDisposition(simulated, row.disposition, row.total);
  }
  const humanDecided = human.confirmedFraud + human.legitimate;
  const humanReviewed = humanDecided + human.escalated;
  return {
    human,
    simulated,
    falseAlarms: human.legitimate,
    precisionAtReview: ratio(human.confirmedFraud, humanDecided),
    confirmationRate: ratio(human.confirmedFraud, humanReviewed),
    falsePositiveRate: ratio(human.legitimate, humanDecided),
  };
}

// ---------------------------------------------------------------------------
// Decision rates, label maturity and money-weighted helpers.
// ---------------------------------------------------------------------------

export interface AssessmentCounts {
  total: number;
  approve: number;
  review: number;
  block: number;
  challenge: number;
  hold: number;
}

export interface AssessmentRates {
  approveRate: number | null;
  reviewRate: number | null;
  blockRate: number | null;
  /** (challenge + hold) / total: step-up friction rather than an outright decision. */
  frictionRate: number | null;
}

/** Rates over one assessment window; every rate is null for an empty window. */
export function assessmentRates(counts: AssessmentCounts): AssessmentRates {
  return {
    approveRate: ratio(counts.approve, counts.total),
    reviewRate: ratio(counts.review, counts.total),
    blockRate: ratio(counts.block, counts.total),
    frictionRate: ratio(counts.challenge + counts.hold, counts.total),
  };
}

export interface MaturityCounts {
  mature: number;
  immature: number;
}

export interface MaturitySummary extends MaturityCounts {
  maturityDays: number;
  /** mature / (mature + immature). */
  maturityRate: number | null;
}

const DAY_MS = 86_400_000;

/**
 * Last instant that counts as mature: a label decided at or before this
 * boundary has waited the full `maturityDays` (the boundary is inclusive).
 */
export function maturityCutoff(now: Date, maturityDays: number): Date {
  return new Date(now.getTime() - maturityDays * DAY_MS);
}

/** Share of decided human labels that have passed the maturity window. */
export function maturitySummary(counts: MaturityCounts, maturityDays: number): MaturitySummary {
  return {
    maturityDays,
    mature: counts.mature,
    immature: counts.immature,
    maturityRate: ratio(counts.mature, counts.mature + counts.immature),
  };
}

export interface AssessmentMoneyRow {
  currency: string | null;
  assessedVolumeMinor: number;
  blockedVolumeMinor: number;
  expectedLossMinor: number;
}

export interface DispositionMoneyRow {
  currency: string | null;
  confirmedFraudMinor: number;
  blockedLegitimateMinor: number;
}

export interface CurrencyMoney {
  currency: string;
  assessedVolumeMinor: number;
  blockedVolumeMinor: number;
  blockedLegitimateMinor: number;
  confirmedFraudMinor: number;
  expectedLossMinor: number;
}

/** Amounts are integer minor units; anything unusable collapses to zero. */
function minorUnits(value: number): number {
  return Number.isFinite(value) ? Math.trunc(value) : 0;
}

/**
 * Merge the two money aggregates by currency. They are queried separately so
 * a joined queue row can never fan out the assessment sums; amounts stay
 * integer minor units and are never summed across currencies.
 */
export function mergeMoneyByCurrency(
  assessments: readonly AssessmentMoneyRow[],
  dispositions: readonly DispositionMoneyRow[],
): CurrencyMoney[] {
  const merged = new Map<string, CurrencyMoney>();
  const bucket = (currency: string): CurrencyMoney => {
    const existing = merged.get(currency);
    if (existing) return existing;
    const created: CurrencyMoney = {
      currency,
      assessedVolumeMinor: 0,
      blockedVolumeMinor: 0,
      blockedLegitimateMinor: 0,
      confirmedFraudMinor: 0,
      expectedLossMinor: 0,
    };
    merged.set(currency, created);
    return created;
  };
  for (const row of assessments) {
    if (!row.currency) continue;
    const entry = bucket(row.currency);
    entry.assessedVolumeMinor += minorUnits(row.assessedVolumeMinor);
    entry.blockedVolumeMinor += minorUnits(row.blockedVolumeMinor);
    entry.expectedLossMinor += minorUnits(row.expectedLossMinor);
  }
  for (const row of dispositions) {
    if (!row.currency) continue;
    const entry = bucket(row.currency);
    entry.blockedLegitimateMinor += minorUnits(row.blockedLegitimateMinor);
    entry.confirmedFraudMinor += minorUnits(row.confirmedFraudMinor);
  }
  return [...merged.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}
