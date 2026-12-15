import { describe, expect, it } from "bun:test";
import {
  caseIdFor,
  casePriority,
  groupAlertsIntoCases,
  slaDueAt,
  topCaseDrivers,
  type CaseCandidate,
} from "../src/risk/cases/case-model";

const NOW = "2026-01-02T00:00:00.000Z";
const HOUR_MS = 3_600_000;

function candidate(overrides: Partial<CaseCandidate> & { queueId: string }): CaseCandidate {
  return {
    txnId: `txn-${overrides.queueId}`,
    payerIdHash: null,
    deviceIdHash: null,
    merchantIdHash: null,
    beneficiaryIdHash: null,
    amountMinor: 10_000,
    score: 0.5,
    expectedLossMinor: 100_000,
    flaggedAt: "2026-01-01T00:00:00.000Z",
    status: "pending",
    reasonCodes: [],
    ...overrides,
  };
}

describe("groupAlertsIntoCases", () => {
  it("groups alerts that share a payer and aggregates the case", () => {
    const groups = groupAlertsIntoCases(
      [
        candidate({
          queueId: "q1",
          payerIdHash: "payer_a",
          expectedLossMinor: 100_000,
          score: 0.4,
          flaggedAt: "2026-01-01T10:00:00.000Z",
        }),
        candidate({
          queueId: "q2",
          payerIdHash: "payer_a",
          deviceIdHash: "dev_x",
          expectedLossMinor: 250_000,
          score: 0.9,
          flaggedAt: "2026-01-01T08:00:00.000Z",
        }),
        candidate({
          queueId: "q3",
          payerIdHash: "payer_b",
          expectedLossMinor: 50_000,
          score: 0.2,
          flaggedAt: "2026-01-01T12:00:00.000Z",
        }),
      ],
      { now: NOW },
    );

    expect(groups).toHaveLength(2);
    const payerA = groups.find((group) => group.primaryEntityHash === "payer_a");
    expect(payerA).toBeDefined();
    expect(payerA?.entityKind).toBe("payer");
    expect(payerA?.caseId).toBe("payer:payer_a");
    expect(payerA?.itemCount).toBe(2);
    expect(payerA?.expectedLossMinor).toBe(350_000);
    expect(payerA?.maxScore).toBe(0.9);
    expect(payerA?.oldestFlaggedAt.toISOString()).toBe("2026-01-01T08:00:00.000Z");
    expect(payerA?.items.map((item) => item.queueId)).toEqual(["q1", "q2"]);
    // The richer payer case outranks the single low-loss payer case.
    expect(groups[0]?.primaryEntityHash).toBe("payer_a");
  });

  it("falls back to device when the payer hash is missing, and honours entityOrder", () => {
    const groups = groupAlertsIntoCases(
      [
        candidate({ queueId: "q1", deviceIdHash: "dev_1", merchantIdHash: "mer_1" }),
        candidate({ queueId: "q2", deviceIdHash: "dev_1" }),
      ],
      { now: NOW },
    );

    expect(groups).toHaveLength(1);
    expect(groups[0]?.entityKind).toBe("device");
    expect(groups[0]?.caseId).toBe("device:dev_1");
    expect(groups[0]?.itemCount).toBe(2);

    const byMerchant = groupAlertsIntoCases(
      [candidate({ queueId: "q3", deviceIdHash: "dev_1", merchantIdHash: "mer_1" })],
      { now: NOW, entityOrder: ["merchant", "device"] },
    );
    expect(byMerchant[0]?.caseId).toBe("merchant:mer_1");
  });

  it("keeps alerts without any entity hash as singleton cases keyed by queue id", () => {
    const groups = groupAlertsIntoCases(
      [candidate({ queueId: "q1" }), candidate({ queueId: "q2" })],
      { now: NOW },
    );

    expect(groups).toHaveLength(2);
    expect(new Set(groups.map((group) => group.caseId)).size).toBe(2);
    for (const group of groups) {
      expect(group.itemCount).toBe(1);
      expect(group.caseId).toBe(caseIdFor(group.entityKind, group.primaryEntityHash));
      expect(group.caseId.endsWith(group.items[0]?.queueId ?? "")).toBe(true);
    }
  });

  it("clamps negative item expected loss so case totals and sort keys stay non-negative", () => {
    const groups = groupAlertsIntoCases(
      [
        candidate({ queueId: "q_neg", payerIdHash: "payer_a", expectedLossMinor: -50_000 }),
        candidate({ queueId: "q_pos", payerIdHash: "payer_a", expectedLossMinor: 10_000 }),
        candidate({ queueId: "q_zero", payerIdHash: "payer_b", expectedLossMinor: -1 }),
      ],
      { now: NOW },
    );

    const payerA = groups.find((group) => group.primaryEntityHash === "payer_a");
    expect(payerA?.expectedLossMinor).toBe(10_000);
    const payerB = groups.find((group) => group.primaryEntityHash === "payer_b");
    expect(payerB?.expectedLossMinor).toBe(0);

    for (const group of groups) {
      expect(group.expectedLossMinor).toBeGreaterThanOrEqual(0);
      expect(group.priority).toBeGreaterThanOrEqual(0);
    }
    // The all-negative case has zero loss and ranks below the richer payer case.
    expect(groups[groups.length - 1]?.primaryEntityHash).toBe("payer_b");
  });

  it("produces deterministic case ids and a stable output order", () => {
    expect(caseIdFor("payer", "abc")).toBe("payer:abc");

    const items = [
      candidate({ queueId: "q_b", payerIdHash: "payer_b", expectedLossMinor: 200_000 }),
      candidate({ queueId: "q_a", payerIdHash: "payer_a", expectedLossMinor: 200_000 }),
      candidate({ queueId: "q_c", payerIdHash: "payer_a", expectedLossMinor: 200_000 }),
    ];
    const first = groupAlertsIntoCases(items, { now: NOW });
    const second = groupAlertsIntoCases(items, { now: NOW });
    expect(second).toEqual(first);

    // Input order does not change the fully sorted output.
    const reversed = groupAlertsIntoCases([...items].reverse(), { now: NOW });
    expect(reversed.map((group) => group.caseId)).toEqual(first.map((group) => group.caseId));
    expect(first.map((group) => group.caseId)).toEqual(["payer:payer_a", "payer:payer_b"]);

    for (let index = 1; index < first.length; index += 1) {
      const previous = first[index - 1]?.priority ?? 0;
      const current = first[index]?.priority ?? 0;
      expect(previous).toBeGreaterThanOrEqual(current);
    }
  });
});

describe("casePriority", () => {
  const base = {
    expectedLossMinor: 100_000,
    oldestFlaggedAt: "2026-01-01T00:00:00.000Z",
    now: NOW,
    maxScore: 0.5,
    itemCount: 1,
  };

  it("is monotonic in expected loss, age, score and repeat count", () => {
    const baseline = casePriority(base);
    expect(casePriority({ ...base, expectedLossMinor: 10_000_000 })).toBeGreaterThan(baseline);
    expect(casePriority({ ...base, oldestFlaggedAt: "2025-12-31T00:00:00.000Z" })).toBeGreaterThan(
      baseline,
    );
    expect(casePriority({ ...base, maxScore: 0.95 })).toBeGreaterThan(baseline);
    expect(casePriority({ ...base, itemCount: 6 })).toBeGreaterThan(baseline);
  });

  it("ranks higher severity above lower severity", () => {
    expect(casePriority({ ...base, severity: "high" })).toBeGreaterThan(
      casePriority({ ...base, severity: "normal" }),
    );
    expect(casePriority({ ...base, severity: "normal" })).toBeGreaterThan(
      casePriority({ ...base, severity: "low" }),
    );
  });

  it("treats future timestamps as zero age and rejects invalid dates", () => {
    const future = casePriority({ ...base, oldestFlaggedAt: "2026-06-01T00:00:00.000Z" });
    const atNow = casePriority({ ...base, oldestFlaggedAt: base.now });
    expect(future).toBe(atNow);
    expect(() => casePriority({ ...base, oldestFlaggedAt: "not-a-date" })).toThrow(RangeError);
  });

  it("parses zone-less ISO timestamps as UTC instead of host-local time", () => {
    const zoned = casePriority(base);
    expect(casePriority({ ...base, oldestFlaggedAt: "2026-01-01T00:00:00" })).toBe(zoned);
    expect(casePriority({ ...base, now: "2026-01-02T00:00:00" })).toBe(zoned);
    expect(casePriority({ ...base, now: "2026-01-02T00:00:00.000Z" })).toBe(zoned);

    const groups = groupAlertsIntoCases(
      [candidate({ queueId: "q1", payerIdHash: "payer_a", flaggedAt: "2026-01-01T00:00:00" })],
      { now: "2026-01-02T00:00:00" },
    );
    expect(groups[0]?.oldestFlaggedAt.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });
});

describe("slaDueAt", () => {
  const flagged = new Date("2026-01-01T00:00:00.000Z");

  it("keeps the base SLA at zero priority and shortens it as priority grows", () => {
    const base = slaDueAt(flagged, 0);
    expect(base.getTime()).toBe(flagged.getTime() + 24 * HOUR_MS);

    const urgent = slaDueAt(flagged, 100);
    expect(urgent.getTime()).toBeLessThan(base.getTime());
    expect(urgent.getTime()).toBeGreaterThanOrEqual(flagged.getTime() + HOUR_MS);
  });

  it("never goes below one hour, even for extreme priority or a tiny base", () => {
    expect(slaDueAt(flagged, 1_000_000).getTime()).toBe(flagged.getTime() + HOUR_MS);
    expect(slaDueAt(flagged, 50, { baseHours: 0.5 }).getTime()).toBe(flagged.getTime() + HOUR_MS);
  });

  it("treats a zero base as the one hour floor, not the 24h default", () => {
    expect(slaDueAt(flagged, 0, { baseHours: 0 }).getTime()).toBe(flagged.getTime() + HOUR_MS);
    expect(slaDueAt(flagged, 0, { baseHours: 0.5 }).getTime()).toBe(flagged.getTime() + HOUR_MS);

    const [group] = groupAlertsIntoCases([candidate({ queueId: "q1", payerIdHash: "payer_a" })], {
      now: NOW,
      slaHours: 0,
    });
    expect(group?.slaDueAt.getTime()).toBe((group?.oldestFlaggedAt.getTime() ?? 0) + HOUR_MS);
  });

  it("throws RangeError for negative or NaN base hours", () => {
    expect(() => slaDueAt(flagged, 0, { baseHours: -1 })).toThrow(RangeError);
    expect(() => slaDueAt(flagged, 0, { baseHours: Number.NaN })).toThrow(RangeError);
  });

  it("respects a custom base and stays inside the bounds for every case", () => {
    const custom = slaDueAt(flagged, 50, { baseHours: 8 });
    expect(custom.getTime()).toBeLessThanOrEqual(flagged.getTime() + 8 * HOUR_MS);
    expect(custom.getTime()).toBeGreaterThanOrEqual(flagged.getTime() + HOUR_MS);

    const groups = groupAlertsIntoCases(
      [
        candidate({
          queueId: "q1",
          payerIdHash: "payer_a",
          expectedLossMinor: 25_000_000,
          score: 0.99,
          flaggedAt: "2025-12-30T00:00:00.000Z",
        }),
      ],
      { now: NOW },
    );
    const group = groups[0];
    expect(group).toBeDefined();
    const oldest = group?.oldestFlaggedAt.getTime() ?? 0;
    expect(group?.slaDueAt.getTime()).toBeGreaterThanOrEqual(oldest + HOUR_MS);
    expect(group?.slaDueAt.getTime()).toBeLessThanOrEqual(oldest + 24 * HOUR_MS);
  });
});

describe("topCaseDrivers", () => {
  it("deduplicates, counts and caps at the limit", () => {
    expect(topCaseDrivers(["RC_A", "RC_B", "RC_A", "RC_C", "RC_B", "RC_A"])).toEqual([
      "RC_A",
      "RC_B",
      "RC_C",
    ]);
    expect(topCaseDrivers(["RC_A", "RC_B", "RC_A", "RC_C"], 2)).toEqual(["RC_A", "RC_B"]);
    expect(topCaseDrivers(["RC_A", "RC_A"], 5)).toEqual(["RC_A"]);
  });

  it("keeps first-occurrence order for ties, trims, and handles empty input", () => {
    expect(topCaseDrivers(["RC_Z", "RC_Y"], 2)).toEqual(["RC_Z", "RC_Y"]);
    expect(topCaseDrivers([" RC_A ", "RC_A", ""], 3)).toEqual(["RC_A"]);
    expect(topCaseDrivers([], 3)).toEqual([]);
    expect(topCaseDrivers(["RC_A"], 0)).toEqual([]);
  });
});
