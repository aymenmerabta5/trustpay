// Append-only hash chain over decision INPUTS.
//
// `analyst_decisions` chains human actions. This chain covers the other half
// of the audit story: every model decision commits the exact policy inputs it
// used (model versions, threshold version, rule-set version, feature-vector
// hash, expected loss and decision time) into a tamper-evident sequence.
//
// Pure module: no `server-only`, database, or network imports.

import { createHash } from "node:crypto";

export interface DecisionInputEntry {
  id: string;
  assessmentId: string;
  subjectId: string | null;
  actorUserId: string | null;
  decision: string;
  action: string | null;
  championModelVersion: string;
  challengerModelVersion: string | null;
  thresholdVersion: string;
  ruleSetVersion: string;
  featureVectorHash: string;
  aggregateHash: string | null;
  score: number;
  expectedLossMinor: number | null;
  expectedFraudLossMinor: number | null;
  decisionAt: Date;
  prevHash: string | null;
}

export interface DecisionInputRecord extends DecisionInputEntry {
  inputHash: string;
  entryHash: string;
}

export type DecisionChainViolation = "prev_hash" | "input_hash" | "entry_hash";

export interface DecisionChainVerification {
  valid: boolean;
  /** Index (in decisionAt,id order) of the first invalid entry. */
  index: number | null;
  entryId: string | null;
  violation: DecisionChainViolation | null;
  checked: number;
}

/** JSON with sorted keys: the exact bytes that are hashed. */
export function stableDecisionJson(parts: Readonly<Record<string, unknown>>): string {
  return JSON.stringify(parts, Object.keys(parts).sort());
}

/** The policy inputs of one decision. Deliberately excludes `prevHash`. */
export function decisionInputPayload(entry: DecisionInputEntry): Record<string, unknown> {
  return {
    assessmentId: entry.assessmentId,
    subjectId: entry.subjectId,
    actorUserId: entry.actorUserId,
    decision: entry.decision,
    action: entry.action,
    championModelVersion: entry.championModelVersion,
    challengerModelVersion: entry.challengerModelVersion,
    thresholdVersion: entry.thresholdVersion,
    ruleSetVersion: entry.ruleSetVersion,
    featureVectorHash: entry.featureVectorHash,
    aggregateHash: entry.aggregateHash,
    score: entry.score,
    expectedLossMinor: entry.expectedLossMinor,
    expectedFraudLossMinor: entry.expectedFraudLossMinor,
    decisionAt: entry.decisionAt.toISOString(),
  };
}

export function hashDecisionInput(entry: DecisionInputEntry): string {
  return createHash("sha256")
    .update(stableDecisionJson(decisionInputPayload(entry)), "utf8")
    .digest("hex");
}

/** Chain link: the entry id, its input hash, the previous link and the time. */
export function decisionAuditEntryPayload(entry: {
  id: string;
  inputHash: string;
  prevHash: string | null;
  decisionAt: Date;
}): Record<string, unknown> {
  return {
    id: entry.id,
    inputHash: entry.inputHash,
    prevHash: entry.prevHash,
    decisionAt: entry.decisionAt.toISOString(),
  };
}

export function hashDecisionAuditEntry(entry: {
  id: string;
  inputHash: string;
  prevHash: string | null;
  decisionAt: Date;
}): string {
  return createHash("sha256")
    .update(stableDecisionJson(decisionAuditEntryPayload(entry)), "utf8")
    .digest("hex");
}

/** Canonical order: decisionAt ascending, then id ascending. */
export function compareDecisionEntries(
  a: Pick<DecisionInputEntry, "id" | "decisionAt">,
  b: Pick<DecisionInputEntry, "id" | "decisionAt">,
): number {
  const byTime = a.decisionAt.getTime() - b.decisionAt.getTime();
  if (byTime !== 0) return byTime;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Verify one decision-input record against the previous link.
 *
 * Returns the first violation (`prev_hash`, `input_hash` or `entry_hash`) or
 * null when the record is intact. `previous` is null at the head of a chain.
 */
export function verifyDecisionInputRecord(
  record: DecisionInputRecord,
  previous: Pick<DecisionInputRecord, "entryHash"> | null,
): DecisionChainViolation | null {
  if (previous && record.prevHash !== previous.entryHash) return "prev_hash";
  if (record.inputHash !== hashDecisionInput(record)) return "input_hash";
  if (
    record.entryHash !==
    hashDecisionAuditEntry({
      id: record.id,
      inputHash: record.inputHash,
      prevHash: record.prevHash,
      decisionAt: record.decisionAt,
    })
  ) {
    return "entry_hash";
  }
  return null;
}

/**
 * Recompute the chain in (decisionAt,id) order and report the first violation:
 * a broken `prevHash` link, an `inputHash` that does not match the stored
 * inputs, or an `entryHash` that does not match the link payload.
 */
export function verifyDecisionInputChain(
  records: readonly DecisionInputRecord[],
): DecisionChainVerification {
  const ordered = [...records].sort(compareDecisionEntries);
  for (const [index, record] of ordered.entries()) {
    const previous = index > 0 ? ordered[index - 1]! : null;
    const violation = verifyDecisionInputRecord(record, previous);
    if (violation) {
      return {
        valid: false,
        index,
        entryId: record.id,
        violation,
        checked: index + 1,
      };
    }
  }
  return { valid: true, index: null, entryId: null, violation: null, checked: ordered.length };
}
