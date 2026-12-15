import { describe, expect, it } from "bun:test";
import {
  CASE_ENTITY_ORDER,
  IncrementalCaseGrouper,
  caseIdFor,
  groupAlertsIntoCases,
  type CaseCandidate,
  type CaseGroup,
} from "../src/risk/cases/case-model";

const NOW = new Date("2026-01-02T00:00:00.000Z");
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

/** Order-independent view of a group for equality assertions. */
function normalize(group: CaseGroup) {
  return {
    caseId: group.caseId,
    entityKind: group.entityKind,
    primaryEntityHash: group.primaryEntityHash,
    linked: group.linkedEntities,
    expectedLossMinor: group.expectedLossMinor,
    maxScore: group.maxScore,
    itemCount: group.itemCount,
    oldestFlaggedAt: group.oldestFlaggedAt.toISOString(),
    priority: group.priority,
    status: group.status,
    assignedAnalystIds: group.assignedAnalystIds,
    claimedAt: group.claimedAt?.toISOString() ?? null,
    topReasonCodes: group.topReasonCodes,
    queueIds: group.items.map((item) => item.queueId).sort(),
  };
}

describe("multi-entity case grouping", () => {
  it("turns 50 alerts from one stolen device into ONE case despite different payers", () => {
    const items = Array.from({ length: 50 }, (_, index) =>
      candidate({
        queueId: `q${index}`,
        payerIdHash: `payer_${index}`,
        deviceIdHash: "stolen_device",
      }),
    );
    const unrelated = candidate({ queueId: "other", payerIdHash: "payer_other" });
    const groups = groupAlertsIntoCases([...items, unrelated], { now: NOW });

    expect(groups).toHaveLength(2);
    const deviceCase = groups.find((group) => group.primaryEntityHash === "stolen_device");
    expect(deviceCase).toBeDefined();
    expect(deviceCase?.caseId).toBe("device:stolen_device");
    expect(deviceCase?.entityKind).toBe("device");
    expect(deviceCase?.itemCount).toBe(50);
    expect(deviceCase?.linkedEntities).toContainEqual({
      kind: "device",
      hash: "stolen_device",
      itemCount: 50,
    });
    expect(groups.find((group) => group.itemCount === 1)?.caseId).toBe("payer:payer_other");
  });

  it("correlates transitively across entity types", () => {
    const items = [
      candidate({ queueId: "a", payerIdHash: "payer_1", deviceIdHash: "device_1" }),
      candidate({
        queueId: "b",
        payerIdHash: "payer_2",
        deviceIdHash: "device_1",
        merchantIdHash: "merchant_1",
      }),
      candidate({ queueId: "c", merchantIdHash: "merchant_1", beneficiaryIdHash: "beneficiary_1" }),
      candidate({ queueId: "d", beneficiaryIdHash: "beneficiary_1" }),
    ];
    const groups = groupAlertsIntoCases(items, { now: NOW });
    expect(groups).toHaveLength(1);
    const group = groups[0]!;
    expect(group.itemCount).toBe(4);
    // device and merchant are each shared by 2 alerts; declared order breaks the tie.
    expect(group.entityKind).toBe("device");
    expect(group.linkedEntities.map((entity) => `${entity.kind}:${entity.hash}`)).toEqual([
      "payer:payer_1",
      "payer:payer_2",
      "device:device_1",
      "merchant:merchant_1",
      "beneficiary:beneficiary_1",
    ]);
  });

  it("names a case by the most-shared entity, independent of input order", () => {
    const items = [
      candidate({ queueId: "a", payerIdHash: "payer_a", merchantIdHash: "merchant_1" }),
      candidate({ queueId: "b", payerIdHash: "payer_b", merchantIdHash: "merchant_1" }),
      candidate({ queueId: "c", payerIdHash: "payer_c", merchantIdHash: "merchant_1" }),
    ];
    const forward = groupAlertsIntoCases(items, { now: NOW });
    const backward = groupAlertsIntoCases([...items].reverse(), { now: NOW });
    expect(forward[0]?.caseId).toBe("merchant:merchant_1");
    expect(backward[0]?.caseId).toBe("merchant:merchant_1");
    expect(normalize(backward[0]!)).toEqual(normalize(forward[0]!));
  });

  it("honours a custom entity order only for naming ties", () => {
    const items = [
      candidate({ queueId: "a", payerIdHash: "payer_a", merchantIdHash: "merchant_1" }),
    ];
    const payerFirst = groupAlertsIntoCases(items, { now: NOW });
    expect(payerFirst[0]?.caseId).toBe("payer:payer_a");
    const merchantFirst = groupAlertsIntoCases(items, {
      now: NOW,
      entityOrder: ["merchant", "payer"],
    });
    expect(merchantFirst[0]?.caseId).toBe("merchant:merchant_1");
  });

  it("keeps an entity-less alert as its own case keyed by queue id", () => {
    const groups = groupAlertsIntoCases(
      [candidate({ queueId: "solo" }), candidate({ queueId: "linked", payerIdHash: "p" })],
      { now: NOW },
    );
    expect(groups).toHaveLength(2);
    const solo = groups.find((group) => group.items[0]?.queueId === "solo");
    expect(solo?.caseId).toBe(caseIdFor("payer", "solo"));
    expect(solo?.entityKind).toBe(CASE_ENTITY_ORDER[0] as "payer");
    expect(solo?.linkedEntities).toEqual([]);
  });

  it("aggregates investigation state, claimants, claim time and alert age", () => {
    const items = [
      candidate({
        queueId: "a",
        deviceIdHash: "device_1",
        status: "in_review",
        assignedAnalystId: "analyst_b",
        claimedAt: "2026-01-01T10:00:00.000Z",
        flaggedAt: "2026-01-01T06:00:00.000Z",
        reasonCodes: ["RC_VELOCITY_1H", "RC_NEW_DEVICE"],
      }),
      candidate({
        queueId: "b",
        deviceIdHash: "device_1",
        status: "escalated",
        assignedAnalystId: "analyst_a",
        claimedAt: "2026-01-01T08:00:00.000Z",
        flaggedAt: "2026-01-01T04:00:00.000Z",
        reasonCodes: ["RC_NEW_DEVICE"],
      }),
    ];
    const [group] = groupAlertsIntoCases(items, { now: NOW });
    expect(group?.status).toBe("escalated");
    expect(group?.assignedAnalystIds).toEqual(["analyst_a", "analyst_b"]);
    expect(group?.claimedAt?.toISOString()).toBe("2026-01-01T08:00:00.000Z");
    expect(group?.oldestFlaggedAt.toISOString()).toBe("2026-01-01T04:00:00.000Z");
    expect(group?.alertAgeHours).toBe(20);
    expect(group?.topReasonCodes).toEqual(["RC_NEW_DEVICE", "RC_VELOCITY_1H"]);
    expect(group?.slaDueAt.getTime()).toBeGreaterThanOrEqual(
      (group?.oldestFlaggedAt.getTime() ?? 0) + HOUR_MS,
    );
  });

  it("closes a case only when every alert is decided or expired", () => {
    const decided = groupAlertsIntoCases(
      [
        candidate({ queueId: "a", deviceIdHash: "d", status: "decided" }),
        candidate({ queueId: "b", deviceIdHash: "d", status: "expired" }),
      ],
      { now: NOW },
    );
    expect(decided[0]?.status).toBe("closed");
    const mixed = groupAlertsIntoCases(
      [
        candidate({ queueId: "a", deviceIdHash: "d", status: "decided" }),
        candidate({ queueId: "b", deviceIdHash: "d", status: "pending" }),
      ],
      { now: NOW },
    );
    expect(mixed[0]?.status).toBe("open");
  });
});

describe("incremental case grouping", () => {
  it("matches batch grouping for any insertion order", () => {
    const items = [
      candidate({ queueId: "q1", payerIdHash: "p1", deviceIdHash: "d1" }),
      candidate({ queueId: "q2", payerIdHash: "p2", deviceIdHash: "d1", merchantIdHash: "m1" }),
      candidate({ queueId: "q3", merchantIdHash: "m1", beneficiaryIdHash: "b1" }),
      candidate({ queueId: "q4", beneficiaryIdHash: "b1" }),
      candidate({ queueId: "q5", payerIdHash: "p9" }),
      candidate({ queueId: "q6" }),
    ];
    const batch = groupAlertsIntoCases(items, { now: NOW })
      .map(normalize)
      .sort((a, b) => (a.caseId < b.caseId ? -1 : 1));

    for (const order of [
      items,
      [...items].reverse(),
      [items[3]!, items[0]!, items[5]!, items[2]!, items[4]!, items[1]!],
    ]) {
      const grouper = new IncrementalCaseGrouper({ now: NOW });
      for (const item of order) grouper.add(item);
      const snapshot = grouper
        .snapshot()
        .map(normalize)
        .sort((a, b) => (a.caseId < b.caseId ? -1 : 1));
      expect(snapshot).toEqual(batch);
      expect(grouper.size).toBe(items.length);
    }
  });

  it("keeps growing one case as a device is reused", () => {
    const grouper = new IncrementalCaseGrouper({ now: NOW });
    for (let index = 0; index < 10; index += 1) {
      grouper.add(candidate({ queueId: `q${index}`, payerIdHash: `p${index}`, deviceIdHash: "d" }));
      const snapshot = grouper.snapshot();
      expect(snapshot).toHaveLength(1);
      expect(snapshot[0]?.itemCount).toBe(index + 1);
      // Once the device is shared by two payers it is the canonical entity.
      if (index >= 1) expect(snapshot[0]?.caseId).toBe("device:d");
    }
  });
});
