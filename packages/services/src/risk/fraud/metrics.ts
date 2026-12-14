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
  /** confirmed_fraud / (confirmed_fraud + legitimate). */
  confirmationRate: number | null;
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
  return {
    human,
    simulated,
    falseAlarms: human.legitimate,
    precisionAtReview: ratio(human.confirmedFraud, humanDecided),
    confirmationRate: ratio(human.confirmedFraud, humanDecided),
  };
}
