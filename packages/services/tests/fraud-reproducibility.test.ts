import { describe, expect, it } from "bun:test";

import {
  canonicalJson,
  hashAggregateSnapshot,
  hashFeatureVector,
  sha256Hex,
  verifyAssessmentReproducibility,
} from "../src/risk/fraud/reproducibility";

describe("canonical JSON", () => {
  it("sorts object keys recursively but keeps array order", () => {
    expect(canonicalJson({ b: 1, a: { d: [3, 2, 1], c: "x" } })).toBe(
      '{"a":{"c":"x","d":[3,2,1]},"b":1}',
    );
    expect(canonicalJson([{ b: 1, a: 2 }])).toBe('[{"a":2,"b":1}]');
  });

  it("drops undefined members instead of emitting them", () => {
    expect(canonicalJson({ a: 1, b: undefined })).toBe('{"a":1}');
  });
});

describe("reproducibility hashes", () => {
  const features = { amount_dzd: 2500, channel: "mobile", payer_txn_count_1h: 3 };
  const shuffled = { payer_txn_count_1h: 3, channel: "mobile", amount_dzd: 2500 };

  it("hashes a feature vector independently of key insertion order", () => {
    expect(hashFeatureVector(features)).toBe(hashFeatureVector(shuffled));
    expect(hashFeatureVector(features)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashFeatureVector({ ...features, amount_dzd: 2501 })).not.toBe(
      hashFeatureVector(features),
    );
  });

  it("hashes the aggregate snapshot stably", () => {
    const snapshot = { asOf: "2026-08-15T11:00:00.000Z", entities: [{ entity: "payer" }] };
    expect(hashAggregateSnapshot(snapshot)).toBe(
      hashAggregateSnapshot({ entities: [{ entity: "payer" }], asOf: snapshot.asOf }),
    );
  });

  it("verifies a matching record and reports a tampered one", () => {
    const aggregateSnapshot = { asOf: "2026-08-15T11:00:00.000Z", entities: [] };
    const valid = verifyAssessmentReproducibility({
      features,
      aggregateSnapshot,
      aggregateHash: hashAggregateSnapshot(aggregateSnapshot),
      featureVectorHash: hashFeatureVector(features),
    });
    expect(valid).toEqual({
      valid: true,
      aggregateHashMatches: true,
      featureVectorHashMatches: true,
      problems: [],
    });

    const tampered = verifyAssessmentReproducibility({
      features: { ...features, amount_dzd: 1 },
      aggregateSnapshot,
      aggregateHash: hashAggregateSnapshot(aggregateSnapshot),
      featureVectorHash: hashFeatureVector(features),
    });
    expect(tampered.valid).toBe(false);
    expect(tampered.featureVectorHashMatches).toBe(false);
    expect(tampered.problems).toContain("feature_vector_hash_mismatch");

    const missing = verifyAssessmentReproducibility({
      features,
      aggregateSnapshot,
      aggregateHash: null,
      featureVectorHash: null,
    });
    expect(missing.valid).toBe(false);
    expect(missing.problems).toEqual(["aggregate_hash_mismatch", "feature_vector_hash_mismatch"]);
  });

  it("includes policy-only values in the feature-vector hash", () => {
    const policyValues = { payer_txn_count_1m: 3, burst_median_gap_ms: 30_000 };
    expect(hashFeatureVector(features, policyValues)).not.toBe(hashFeatureVector(features));
    expect(hashFeatureVector(features, policyValues)).toBe(
      hashFeatureVector({ ...features }, { ...policyValues }),
    );
    const aggregateSnapshot = { asOf: "2026-08-15T11:00:00.000Z", policyValues };
    const check = verifyAssessmentReproducibility({
      features,
      policyValues,
      aggregateSnapshot,
      aggregateHash: hashAggregateSnapshot(aggregateSnapshot),
      featureVectorHash: hashFeatureVector(features, policyValues),
    });
    expect(check.valid).toBe(true);
  });

  it("matches the known sha256 vector", () => {
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
