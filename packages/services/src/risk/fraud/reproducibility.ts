// Per-decision reproducibility helpers for the C1 fraud detector.
//
// A persisted assessment must be explainable later: which event time was
// judged, which velocity windows were used, what aggregate snapshot the model
// saw, and which exact feature vector produced the score. Everything here is a
// canonical, order-independent hash so the audit path can recompute and compare
// instead of trusting the stored copy.
//
// Pure module: no `server-only`, DB or network imports.

import { createHash } from "node:crypto";

/** JSON with recursively sorted keys: the exact bytes that are hashed. */
export function canonicalJson(value: unknown): string {
  const normalize = (entry: unknown): unknown => {
    if (Array.isArray(entry)) return entry.map(normalize);
    if (entry && typeof entry === "object") {
      const record = entry as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(record).sort()) {
        const normalized = normalize(record[key]);
        if (normalized !== undefined) out[key] = normalized;
      }
      return out;
    }
    return entry;
  };
  return JSON.stringify(normalize(value));
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Hash of the exact feature vector (all 34 model features + policy values). */
export function hashFeatureVector(
  features: Readonly<Record<string, number | string>>,
  policyValues?: Readonly<Record<string, number | string>>,
): string {
  const payload = policyValues === undefined ? features : { ...features, ...policyValues };
  return sha256Hex(canonicalJson(payload));
}

/** Hash of a velocity/aggregate snapshot (already identifier-free). */
export function hashAggregateSnapshot(snapshot: unknown): string {
  return sha256Hex(canonicalJson(snapshot));
}

export interface AssessmentReproducibility {
  eventTime: Date;
  windowDefinition: unknown;
  aggregateSnapshot: unknown;
  aggregateHash: string;
  featureVectorHash: string;
  calibratedScore: number | null;
  productionProbability: number | null;
  calibratorVersion: string | null;
  challengeIntent: unknown;
  policySnapshot: unknown;
}

export interface ReproducibilityCheck {
  valid: boolean;
  aggregateHashMatches: boolean;
  featureVectorHashMatches: boolean;
  problems: string[];
}

/**
 * Recompute the hashes from the persisted payloads and compare them with the
 * stored digests. Used by the read/audit path: a mismatch means the row was
 * edited or the serving code changed without a version bump.
 */
export function verifyAssessmentReproducibility(record: {
  features: Readonly<Record<string, number | string>>;
  /** Policy-only values persisted with the aggregate snapshot. */
  policyValues?: Readonly<Record<string, number | string>> | null;
  aggregateSnapshot: unknown;
  aggregateHash: string | null;
  featureVectorHash: string | null;
}): ReproducibilityCheck {
  const problems: string[] = [];
  const aggregateHashMatches =
    record.aggregateHash !== null &&
    record.aggregateHash === hashAggregateSnapshot(record.aggregateSnapshot);
  if (!aggregateHashMatches) problems.push("aggregate_hash_mismatch");
  const featureVectorHashMatches =
    record.featureVectorHash !== null &&
    record.featureVectorHash ===
      hashFeatureVector(record.features, record.policyValues ?? undefined);
  if (!featureVectorHashMatches) problems.push("feature_vector_hash_mismatch");
  return {
    valid: problems.length === 0,
    aggregateHashMatches,
    featureVectorHashMatches,
    problems,
  };
}
