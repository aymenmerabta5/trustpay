import { LifecycleError } from "./errors";

/**
 * Pure lifecycle policy: refund fee pro-ration, merchant fee snapshots and
 * recurring cadence arithmetic. No `server-only`/DB imports so this is
 * directly `bun test`-able. All amounts are integer minor units.
 */

export type RecurringInterval = "day" | "week" | "month" | "year";

/** Escrow transfers auto-release to the recipient after this timeout. */
export const ESCROW_RELEASE_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000;

/** Dispute statuses that freeze refunds and escrow release. */
export const OPEN_DISPUTE_STATUSES = [
  "open",
  "under_review",
  "in_review",
  "pending",
  "escalated",
] as const;

export function normalizeCurrencyCode(currency: string): string {
  const normalized = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) {
    throw new LifecycleError("LIFECYCLE_INVALID_CURRENCY", "Currency code is invalid");
  }
  return normalized;
}

export function assertPositiveAmountMinor(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new LifecycleError(
      "LIFECYCLE_INVALID_AMOUNT",
      "Amount must be a positive integer number of minor units",
    );
  }
}

/**
 * Pro-rata share of the original fee attributable to a partial refund:
 * `floor(originalFee * refundAmount / originalAmount)`, capped at the
 * original fee. A full refund reverses the whole original fee; a partial
 * refund reverses the same fraction of the fee.
 */
export function computeProRataFeeReversal(input: {
  originalAmountMinor: number;
  originalFeeMinor: number;
  refundAmountMinor: number;
}): number {
  const { originalAmountMinor, originalFeeMinor, refundAmountMinor } = input;
  if (!Number.isSafeInteger(originalAmountMinor) || originalAmountMinor <= 0) return 0;
  if (!Number.isSafeInteger(originalFeeMinor) || originalFeeMinor <= 0) return 0;
  if (!Number.isSafeInteger(refundAmountMinor) || refundAmountMinor <= 0) return 0;
  const clampedRefund = Math.min(refundAmountMinor, originalAmountMinor);
  const proRata = Math.floor((originalFeeMinor * clampedRefund) / originalAmountMinor);
  return Math.min(proRata, originalFeeMinor);
}

/**
 * Merchant fee snapshot for a recurring debit: `floor(amount*bps/10000) +
 * fixed`, never consuming the whole debit (fee is capped at amount-1).
 */
export function computeMerchantFeeMinor(input: {
  amountMinor: number;
  feeBps: number;
  feeFixedMinor: number;
}): number {
  assertPositiveAmountMinor(input.amountMinor);
  const bpsFee = Math.floor((input.amountMinor * input.feeBps) / 10_000);
  const fee = bpsFee + Math.max(0, input.feeFixedMinor);
  if (input.amountMinor <= 1) return 0;
  return Math.min(Math.max(fee, 0), input.amountMinor - 1);
}

/** Advances a run date by one cadence interval (month/year clamp the day). */
export function advanceCadence(date: Date, interval: RecurringInterval): Date {
  const next = new Date(date);
  if (interval === "day") {
    next.setUTCDate(next.getUTCDate() + 1);
  } else if (interval === "week") {
    next.setUTCDate(next.getUTCDate() + 7);
  } else if (interval === "month") {
    const day = next.getUTCDate();
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const daysInMonth = new Date(
      Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
    ).getUTCDate();
    next.setUTCDate(Math.min(day, daysInMonth));
  } else {
    const day = next.getUTCDate();
    next.setUTCDate(1);
    next.setUTCFullYear(next.getUTCFullYear() + 1);
    const daysInMonth = new Date(
      Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
    ).getUTCDate();
    next.setUTCDate(Math.min(day, daysInMonth));
  }
  return next;
}

export function isOpenDisputeStatus(status: string): boolean {
  return (OPEN_DISPUTE_STATUSES as readonly string[]).includes(status);
}
