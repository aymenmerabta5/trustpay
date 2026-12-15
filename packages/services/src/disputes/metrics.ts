/**
 * Pure dispute analytics: windowed KPIs over buyer-protection disputes.
 *
 * No `server-only`, DB or ambient-clock imports: `now` is injected by the
 * caller so every summary is deterministic for a given input. The service in
 * `service.ts` selects the rows; this module only models and aggregates them.
 *
 * Money is always integer minor units. Amounts are grouped per currency and
 * never summed across currencies. The window is `created_at >= now - days`
 * (inclusive), clamped to 1..365 days with a 30-day default.
 *
 * Status semantics (frozen `disputes.status` column):
 * - `open` / `under_review` are non-terminal;
 * - `resolved` / `withdrawn` are terminal;
 * - `overdue` counts non-terminal disputes whose `due_at` is in the past.
 */

import { isTerminalDisputeStatus } from "./pure";

/** The dispute columns the KPI summary needs (a Drizzle select shape). */
export interface DisputeMetricRow {
  currency: string;
  amountMinor: number;
  status: string;
  resolution: string | null;
  reasonCode: string;
  dueAt: Date | null;
  resolvedAt: Date | null;
  createdAt: Date;
}

export interface DisputeMetrics {
  windowDays: number;
  totals: {
    total: number;
    open: number;
    underReview: number;
    resolved: number;
    withdrawn: number;
    /** `due_at < now` and the dispute is not terminal. */
    overdue: number;
  };
  resolutions: {
    resolvedBuyer: number;
    resolvedSeller: number;
    split: number;
    decided: number;
    /** resolvedBuyer / decided, null when decided = 0. */
    buyerWinRate: number | null;
  };
  reasonMix: Array<{ reasonCode: string; count: number }>;
  byCurrency: Array<{
    currency: string;
    /** All disputes opened in the window. */
    disputedAmountMinor: number;
    /** Non-terminal disputes. */
    openAmountMinor: number;
    /** Resolved disputes. */
    resolvedAmountMinor: number;
  }>;
  /** Mean (resolved_at - created_at) hours over resolved rows, null if none. */
  avgResolutionHours: number | null;
}

export interface DisputeMetricsOptions {
  /** Reference time for the window and the overdue check. */
  now: Date;
  /** Trailing window in days (default 30, clamped to 1..365). */
  days?: number;
}

export const DISPUTE_METRICS_DEFAULT_WINDOW_DAYS = 30;
export const DISPUTE_METRICS_MIN_WINDOW_DAYS = 1;
export const DISPUTE_METRICS_MAX_WINDOW_DAYS = 365;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** Clamps the requested window to 1..365 days, defaulting to 30. */
export function clampDisputeMetricsWindowDays(days: number | undefined): number {
  const requested = days ?? DISPUTE_METRICS_DEFAULT_WINDOW_DAYS;
  if (!Number.isFinite(requested)) return DISPUTE_METRICS_DEFAULT_WINDOW_DAYS;
  return Math.min(
    Math.max(Math.trunc(requested), DISPUTE_METRICS_MIN_WINDOW_DAYS),
    DISPUTE_METRICS_MAX_WINDOW_DAYS,
  );
}

/** Inclusive start of the trailing window (`now - days`). */
export function disputeMetricsWindowStart(now: Date, days?: number): Date {
  return new Date(now.getTime() - clampDisputeMetricsWindowDays(days) * DAY_MS);
}

function validTime(value: Date | null): number | null {
  if (!value) return null;
  const time = value.getTime();
  return Number.isNaN(time) ? null : time;
}

/** Amounts from the DB are integers; a non-finite value must not poison the sum. */
function finiteAmountMinor(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

interface CurrencyBook {
  disputedAmountMinor: number;
  openAmountMinor: number;
  resolvedAmountMinor: number;
}

/**
 * Aggregates dispute rows into the KPI DTO. Rows outside the trailing window
 * are ignored (the service already filters in SQL; repeating it here keeps the
 * pure function correct on its own).
 */
export function summarizeDisputeMetrics(
  rows: readonly DisputeMetricRow[],
  options: DisputeMetricsOptions,
): DisputeMetrics {
  const days = clampDisputeMetricsWindowDays(options.days);
  const nowTime = options.now.getTime();
  const windowStart = nowTime - days * DAY_MS;

  const totals = {
    total: 0,
    open: 0,
    underReview: 0,
    resolved: 0,
    withdrawn: 0,
    overdue: 0,
  };
  const resolutions = { resolvedBuyer: 0, resolvedSeller: 0, split: 0 };
  const reasons = new Map<string, number>();
  const currencies = new Map<string, CurrencyBook>();
  let resolutionHoursTotal = 0;
  let resolutionHoursCount = 0;

  for (const row of rows) {
    const createdAt = validTime(row.createdAt);
    if (createdAt === null || createdAt < windowStart) continue;

    totals.total += 1;
    if (row.status === "open") totals.open += 1;
    else if (row.status === "under_review") totals.underReview += 1;
    else if (row.status === "resolved") totals.resolved += 1;
    else if (row.status === "withdrawn") totals.withdrawn += 1;

    const dueAt = validTime(row.dueAt);
    if (dueAt !== null && dueAt < nowTime && !isTerminalDisputeStatus(row.status)) {
      totals.overdue += 1;
    }

    if (row.resolution === "resolved_buyer") resolutions.resolvedBuyer += 1;
    else if (row.resolution === "resolved_seller") resolutions.resolvedSeller += 1;
    else if (row.resolution === "split") resolutions.split += 1;

    reasons.set(row.reasonCode, (reasons.get(row.reasonCode) ?? 0) + 1);

    const amountMinor = finiteAmountMinor(row.amountMinor);
    const book = currencies.get(row.currency) ?? {
      disputedAmountMinor: 0,
      openAmountMinor: 0,
      resolvedAmountMinor: 0,
    };
    book.disputedAmountMinor += amountMinor;
    if (!isTerminalDisputeStatus(row.status)) book.openAmountMinor += amountMinor;
    if (row.status === "resolved") book.resolvedAmountMinor += amountMinor;
    currencies.set(row.currency, book);

    if (row.status === "resolved") {
      const resolvedAt = validTime(row.resolvedAt);
      if (resolvedAt !== null) {
        // Clock skew must not produce a negative resolution time.
        resolutionHoursTotal += Math.max(0, resolvedAt - createdAt) / HOUR_MS;
        resolutionHoursCount += 1;
      }
    }
  }

  const decided = resolutions.resolvedBuyer + resolutions.resolvedSeller + resolutions.split;

  return {
    windowDays: days,
    totals,
    resolutions: {
      ...resolutions,
      decided,
      buyerWinRate: decided === 0 ? null : resolutions.resolvedBuyer / decided,
    },
    reasonMix: [...reasons.entries()]
      .map(([reasonCode, count]) => ({ reasonCode, count }))
      .sort((a, b) => b.count - a.count || a.reasonCode.localeCompare(b.reasonCode)),
    byCurrency: [...currencies.entries()]
      .map(([currency, book]) => ({ currency, ...book }))
      .sort((a, b) => a.currency.localeCompare(b.currency)),
    avgResolutionHours:
      resolutionHoursCount === 0 ? null : resolutionHoursTotal / resolutionHoursCount,
  };
}
