import { describe, expect, it } from "bun:test";
import {
  clampDisputeMetricsWindowDays,
  summarizeDisputeMetrics,
  type DisputeMetricRow,
} from "../src/disputes/metrics";

const NOW = new Date("2026-02-01T00:00:00.000Z");

function row(overrides: Partial<DisputeMetricRow> = {}): DisputeMetricRow {
  return {
    currency: "USD",
    amountMinor: 10_000,
    status: "open",
    resolution: null,
    reasonCode: "product_not_received",
    dueAt: null,
    resolvedAt: null,
    createdAt: new Date("2026-01-10T00:00:00.000Z"),
    ...overrides,
  };
}

describe("clampDisputeMetricsWindowDays", () => {
  it("defaults to 30 days and clamps to 1..365", () => {
    expect(clampDisputeMetricsWindowDays(undefined)).toBe(30);
    expect(clampDisputeMetricsWindowDays(0)).toBe(1);
    expect(clampDisputeMetricsWindowDays(-5)).toBe(1);
    expect(clampDisputeMetricsWindowDays(999)).toBe(365);
    expect(clampDisputeMetricsWindowDays(12.9)).toBe(12);
    expect(clampDisputeMetricsWindowDays(Number.NaN)).toBe(30);
  });
});

describe("summarizeDisputeMetrics", () => {
  it("returns zeros and nulls for empty input", () => {
    const metrics = summarizeDisputeMetrics([], { now: NOW });
    expect(metrics.windowDays).toBe(30);
    expect(metrics.totals).toEqual({
      total: 0,
      open: 0,
      underReview: 0,
      resolved: 0,
      withdrawn: 0,
      overdue: 0,
    });
    expect(metrics.resolutions).toEqual({
      resolvedBuyer: 0,
      resolvedSeller: 0,
      split: 0,
      decided: 0,
      buyerWinRate: null,
    });
    expect(metrics.reasonMix).toEqual([]);
    expect(metrics.byCurrency).toEqual([]);
    expect(metrics.avgResolutionHours).toBeNull();
  });

  it("counts statuses only inside the trailing window", () => {
    const windowStart = new Date(NOW.getTime() - 30 * 86_400_000);
    const metrics = summarizeDisputeMetrics(
      [
        row({ status: "open" }),
        row({ status: "under_review" }),
        row({ status: "resolved", resolution: "resolved_buyer" }),
        row({ status: "withdrawn" }),
        row({ status: "open", createdAt: windowStart }),
        row({ status: "open", createdAt: new Date(windowStart.getTime() - 1) }),
      ],
      { now: NOW, days: 30 },
    );
    expect(metrics.totals.total).toBe(5);
    expect(metrics.totals.open).toBe(2);
    expect(metrics.totals.underReview).toBe(1);
    expect(metrics.totals.resolved).toBe(1);
    expect(metrics.totals.withdrawn).toBe(1);
    expect(metrics.windowDays).toBe(30);
  });

  it("reports the clamped window in the output", () => {
    expect(summarizeDisputeMetrics([], { now: NOW, days: 0 }).windowDays).toBe(1);
    expect(summarizeDisputeMetrics([], { now: NOW, days: 400 }).windowDays).toBe(365);
  });

  it("counts overdue only for non-terminal disputes past due_at", () => {
    const past = new Date("2026-01-20T00:00:00.000Z");
    const future = new Date("2026-02-10T00:00:00.000Z");
    const metrics = summarizeDisputeMetrics(
      [
        row({ status: "open", dueAt: past }),
        row({ status: "under_review", dueAt: past }),
        row({ status: "resolved", resolution: "resolved_seller", dueAt: past }),
        row({ status: "withdrawn", dueAt: past }),
        row({ status: "open", dueAt: future }),
        row({ status: "open", dueAt: null }),
        row({ status: "open", dueAt: NOW }),
      ],
      { now: NOW },
    );
    expect(metrics.totals.overdue).toBe(2);
  });

  it("derives the buyer win rate from decided resolutions", () => {
    const metrics = summarizeDisputeMetrics(
      [
        row({ status: "resolved", resolution: "resolved_buyer" }),
        row({ status: "resolved", resolution: "resolved_buyer" }),
        row({ status: "resolved", resolution: "resolved_seller" }),
        row({ status: "resolved", resolution: "split" }),
        row({ status: "resolved", resolution: "unknown" }),
        row({ status: "open", resolution: null }),
      ],
      { now: NOW },
    );
    expect(metrics.resolutions.resolvedBuyer).toBe(2);
    expect(metrics.resolutions.resolvedSeller).toBe(1);
    expect(metrics.resolutions.split).toBe(1);
    expect(metrics.resolutions.decided).toBe(4);
    expect(metrics.resolutions.buyerWinRate).toBe(0.5);
  });

  it("returns a null win rate when nothing was decided", () => {
    const metrics = summarizeDisputeMetrics([row(), row({ status: "withdrawn" })], { now: NOW });
    expect(metrics.resolutions.decided).toBe(0);
    expect(metrics.resolutions.buyerWinRate).toBeNull();
  });

  it("groups amounts per currency without summing across currencies", () => {
    const metrics = summarizeDisputeMetrics(
      [
        row({ currency: "USD", status: "open", amountMinor: 10_000 }),
        row({
          currency: "USD",
          status: "resolved",
          resolution: "resolved_buyer",
          amountMinor: 5_000,
        }),
        row({ currency: "USD", status: "withdrawn", amountMinor: 2_000 }),
        row({ currency: "USD", status: "resolved", resolution: "split", amountMinor: 3_000 }),
        row({ currency: "EUR", status: "under_review", amountMinor: 7_000 }),
      ],
      { now: NOW },
    );

    expect(metrics.byCurrency.map((book) => book.currency)).toEqual(["EUR", "USD"]);
    expect(metrics.byCurrency[0]).toEqual({
      currency: "EUR",
      disputedAmountMinor: 7_000,
      openAmountMinor: 7_000,
      resolvedAmountMinor: 0,
    });
    expect(metrics.byCurrency[1]).toEqual({
      currency: "USD",
      disputedAmountMinor: 20_000,
      openAmountMinor: 10_000,
      resolvedAmountMinor: 8_000,
    });
  });

  it("ignores a non-finite amount so it cannot poison a currency total", () => {
    const metrics = summarizeDisputeMetrics(
      [
        row({ amountMinor: 1_000 }),
        row({ amountMinor: Number.NaN }),
        row({ amountMinor: Number.POSITIVE_INFINITY }),
      ],
      { now: NOW },
    );
    expect(metrics.byCurrency).toEqual([
      {
        currency: "USD",
        disputedAmountMinor: 1_000,
        openAmountMinor: 1_000,
        resolvedAmountMinor: 0,
      },
    ]);
  });

  it("averages resolution hours over resolved rows only", () => {
    const metrics = summarizeDisputeMetrics(
      [
        row({
          status: "resolved",
          resolution: "resolved_buyer",
          createdAt: new Date("2026-01-05T00:00:00.000Z"),
          resolvedAt: new Date("2026-01-05T02:00:00.000Z"),
        }),
        row({
          status: "resolved",
          resolution: "resolved_seller",
          createdAt: new Date("2026-01-06T00:00:00.000Z"),
          resolvedAt: new Date("2026-01-06T04:00:00.000Z"),
        }),
        // Not resolved: ignored even with a resolved_at value.
        row({ status: "open", resolvedAt: new Date("2026-01-07T00:00:00.000Z") }),
        // Resolved without a resolved_at: cannot contribute a duration.
        row({ status: "resolved", resolution: "split", resolvedAt: null }),
        // Clock skew clamps to zero instead of a negative duration.
        row({
          status: "resolved",
          resolution: "split",
          createdAt: new Date("2026-01-08T00:00:00.000Z"),
          resolvedAt: new Date("2026-01-07T00:00:00.000Z"),
        }),
      ],
      { now: NOW },
    );
    expect(metrics.avgResolutionHours).toBe(2);
  });

  it("keeps the reason mix deterministic: count desc, then reason code", () => {
    const metrics = summarizeDisputeMetrics(
      [
        row({ reasonCode: "other" }),
        row({ reasonCode: "fraud" }),
        row({ reasonCode: "fraud" }),
        row({ reasonCode: "duplicate" }),
        row({ reasonCode: "other" }),
      ],
      { now: NOW },
    );
    expect(metrics.reasonMix).toEqual([
      { reasonCode: "fraud", count: 2 },
      { reasonCode: "other", count: 2 },
      { reasonCode: "duplicate", count: 1 },
    ]);
  });
});
