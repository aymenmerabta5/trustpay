import { describe, expect, it } from "bun:test";
import {
  hashDecisionEntry,
  verifyDecisionChain,
  type DecisionChainEntry,
  type DecisionChainRecord,
} from "@repo/database/schema";

function makeEntry(
  id: string,
  occurredAt: Date,
  prevHash: string | null,
  action = "import",
): DecisionChainRecord {
  const entry: DecisionChainEntry = {
    id,
    prevHash,
    queueId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    txnId: "TX-TEST-0001",
    actorType: "system",
    actorId: "qr-fraud-detector",
    action,
    fromStatus: null,
    toStatus: "pending",
    dispositionBefore: null,
    dispositionAfter: null,
    reasonCodes: ["RC_NEW_DEVICE"],
    scoreSnapshot: 0.42,
    notes: null,
    requestId: null,
    occurredAt,
  };
  return { ...entry, entryHash: hashDecisionEntry(entry) };
}

function chain(): DecisionChainRecord[] {
  const t0 = new Date("2026-08-15T12:00:00.000Z");
  const first = makeEntry("id-1", t0, null, "import");
  const second = makeEntry("id-2", new Date(t0.getTime() + 60_000), first.entryHash, "claim");
  const third = makeEntry(
    "id-3",
    new Date(t0.getTime() + 120_000),
    second.entryHash,
    "set_disposition",
  );
  return [first, second, third];
}

describe("decision-log hash chain", () => {
  it("accepts an intact chain regardless of input order", () => {
    const entries = chain();
    expect(verifyDecisionChain(entries).valid).toBe(true);
    expect(verifyDecisionChain([entries[2]!, entries[0]!, entries[1]!]).valid).toBe(true);
  });

  it("reports the first tampered entry hash", () => {
    const entries = chain();
    entries[1] = { ...entries[1]!, action: "override" };
    const result = verifyDecisionChain(entries);
    expect(result.valid).toBe(false);
    expect(result.index).toBe(1);
    expect(result.entryId).toBe("id-2");
    expect(result.violation).toBe("entry_hash");
  });

  it("reports a broken prev-hash link", () => {
    const entries = chain();
    entries[2] = { ...entries[2]!, prevHash: "deadbeef" };
    const result = verifyDecisionChain(entries);
    expect(result.valid).toBe(false);
    expect(result.index).toBe(2);
    expect(result.entryId).toBe("id-3");
    expect(result.violation).toBe("prev_hash");
  });

  it("orders same-instant entries by id and detects an inverted chain", () => {
    const at = new Date("2026-08-15T12:00:00.000Z");
    const a = makeEntry("id-a", at, null, "import");
    const b = makeEntry("id-b", at, a.entryHash, "claim");
    expect(verifyDecisionChain([b, a]).valid).toBe(true);

    // A chain written b -> a cannot verify once sorted by (occurredAt,id).
    const invertedB = makeEntry("id-b", at, null, "claim");
    const invertedA = makeEntry("id-a", at, invertedB.entryHash, "import");
    const result = verifyDecisionChain([invertedA, invertedB]);
    expect(result.valid).toBe(false);
    expect(result.violation).toBe("prev_hash");
  });

  it("accepts a mid-chain slice (per-queue history)", () => {
    const entries = chain();
    expect(verifyDecisionChain(entries.slice(1)).valid).toBe(true);
  });

  it("hashes the full payload, not just the action", () => {
    const at = new Date("2026-08-15T12:00:00.000Z");
    const base = makeEntry("id-1", at, null, "import");
    const changed = { ...base, notes: "tampered note" };
    expect(verifyDecisionChain([changed]).valid).toBe(false);
  });
});
