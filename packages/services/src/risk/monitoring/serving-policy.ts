// Serving policy shared by the champion registry and the scoring path.
//
// The registry is the source of truth for the *policy* that production serves:
// which model version is champion and the review/block thresholds it was
// promoted with. The CatBoost artifact itself ships with the application, so
// the champion row governs thresholds and provenance, not weights.
//
// A challenger is one of two honest kinds:
//   - "ruleset": the transparent rule layer alone (no model score is used), so
//     it is a genuinely independent challenger while the only CatBoost artifact
//     in the repository stays the champion's;
//   - "threshold_policy": the same champion artifact under a different
//     threshold policy. This is deliberately labelled because it does NOT
//     produce an independent score.
//
// Pure module: no `server-only`, database, or network imports.

import { createHash } from "node:crypto";

import type { FraudDecisionValue } from "../fraud/policy";

/**
 * Deterministic UUID (RFC 4122 version 5 shape) from identity parts.
 *
 * Used to give replayable writes a stable primary key: a retry inserts the
 * same id and `on conflict do nothing` keeps exactly one row, without needing a
 * new unique index.
 */
export function deterministicUuid(parts: readonly string[]): string {
  const digest = createHash("sha256").update(parts.join("|"), "utf8").digest();
  const bytes = Buffer.from(digest.subarray(0, 16));
  bytes[6] = ((bytes[6] as number) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] as number) & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface ServingThresholds {
  review: number;
  block: number;
}

export interface ServingPolicy {
  modelName: string;
  modelVersion: string;
  artifactHash: string | null;
  thresholds: ServingThresholds;
  /** `registry` when a champion row supplied the policy, `shipped` otherwise. */
  source: "registry" | "shipped";
  activatedAt: Date | null;
}

export type ChallengerKind = "ruleset" | "threshold_policy";

export interface ChallengerDecision {
  kind: ChallengerKind;
  decision: FraudDecisionValue;
  score: number;
}

/**
 * Validate registry thresholds. Unlike the artifact validator this permits the
 * open bounds (0 and 1) an operator may configure, but still requires an
 * ordered, finite pair; anything else returns null and the caller keeps the
 * shipped policy instead of failing a payment.
 */
export function normalizeServingThresholds(
  thresholds: Readonly<Record<string, number>> | null | undefined,
): ServingThresholds | null {
  if (!thresholds) return null;
  const review = thresholds["review"];
  const block = thresholds["block"];
  if (
    typeof review !== "number" ||
    typeof block !== "number" ||
    !Number.isFinite(review) ||
    !Number.isFinite(block) ||
    review < 0 ||
    block > 1 ||
    review > block
  ) {
    return null;
  }
  return { review, block };
}

/** Two-threshold decision under an explicit policy. */
export function decisionForThresholds(
  score: number,
  thresholds: ServingThresholds,
): FraudDecisionValue {
  if (score >= thresholds.block) return "block";
  if (score >= thresholds.review) return "review";
  return "approve";
}

const DECISION_SEVERITY: Record<FraudDecisionValue, number> = {
  approve: 0,
  review: 0.5,
  block: 1,
};

/** Ordinal policy score for the ruleset challenger (not a probability). */
export function severityScore(decision: FraudDecisionValue): number {
  return DECISION_SEVERITY[decision];
}

/** Declared challenger kind; undocumented metadata defaults to the ruleset. */
export function challengerKindOf(
  metadata: Readonly<Record<string, unknown>> | null,
): ChallengerKind {
  return metadata?.["challengerKind"] === "threshold_policy" ? "threshold_policy" : "ruleset";
}

/**
 * Score a challenger without pretending it shares the champion's model:
 * a ruleset challenger uses only the rule decision, while a threshold-policy
 * challenger reuses the champion score and is explicitly labelled as such.
 */
export function challengerPolicyDecision(input: {
  kind: ChallengerKind;
  modelScore: number;
  ruleDecision: FraudDecisionValue;
  thresholds: ServingThresholds;
}): ChallengerDecision {
  if (!Number.isFinite(input.modelScore)) {
    throw new RangeError("modelScore must be finite");
  }
  if (input.kind === "ruleset") {
    return {
      kind: "ruleset",
      decision: input.ruleDecision,
      score: severityScore(input.ruleDecision),
    };
  }
  return {
    kind: "threshold_policy",
    decision: decisionForThresholds(input.modelScore, input.thresholds),
    score: input.modelScore,
  };
}
