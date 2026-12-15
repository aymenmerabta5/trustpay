import "server-only";

import { createHash } from "node:crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import { riskRuleSetVersions, riskThresholdVersions, type db as defaultDb } from "@repo/database";
import { ruleSetContentHash, type RuleSetMember } from "../failsafe/rules-lifecycle";

type Database = typeof defaultDb;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Executor = Database | Transaction;

/** One rule as frozen into a rule-set version. */
export interface RuleSetVersionRule {
  code: string;
  version: number;
  status: string;
  enabled: boolean;
  action: string;
  priority: number;
  condition: Record<string, unknown>;
  owner: string;
  createdAt: Date;
}

export interface ThresholdVersionInput {
  modelName: string;
  modelVersion: string;
  review: number;
  block: number;
  /** Extra policy numbers (amount bands, cost matrix) bound into the hash. */
  policy?: Record<string, number>;
}

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function assertThresholds(input: ThresholdVersionInput): void {
  for (const [field, value] of [
    ["review", input.review],
    ["block", input.block],
  ] as const) {
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      throw new RangeError(`${field} threshold must be a finite number within [0, 1]`);
    }
  }
  if (input.review > input.block) {
    throw new RangeError("review threshold must be <= block threshold");
  }
  for (const [key, value] of Object.entries(input.policy ?? {})) {
    if (!Number.isFinite(value)) throw new RangeError(`policy.${key} must be finite`);
  }
}

/**
 * Content-addressed threshold version. The same model version and threshold
 * values always produce the same id, so re-scoring never duplicates rows.
 */
export function thresholdVersionOf(input: ThresholdVersionInput): string {
  assertThresholds(input);
  const policy = Object.fromEntries(
    Object.entries(input.policy ?? {}).sort(([a], [b]) => a.localeCompare(b)),
  );
  const canonical = JSON.stringify({
    modelName: input.modelName,
    modelVersion: input.modelVersion,
    review: input.review,
    block: input.block,
    policy,
  });
  return `thr_${sha256(canonical).slice(0, 24)}`;
}

/** Record a threshold policy version (idempotent) and return its version id. */
export async function ensureThresholdVersion(
  executor: Executor,
  input: ThresholdVersionInput & { createdById?: string | null; at?: Date },
): Promise<string> {
  const version = thresholdVersionOf(input);
  await executor
    .insert(riskThresholdVersions)
    .values({
      version,
      modelName: input.modelName,
      modelVersion: input.modelVersion,
      review: input.review,
      block: input.block,
      policy: input.policy ?? {},
      status: "recorded",
      createdById: input.createdById ?? null,
      ...(input.at ? { activatedAt: input.at } : {}),
    })
    .onConflictDoNothing({ target: riskThresholdVersions.version });
  return version;
}

/** Make one recorded threshold version the active one for its model and retire the rest. */
export async function activateThresholdVersion(
  executor: Executor,
  input: { version: string; modelName: string; at: Date },
): Promise<void> {
  await executor
    .update(riskThresholdVersions)
    .set({ status: "retired", retiredAt: input.at })
    .where(
      and(
        eq(riskThresholdVersions.modelName, input.modelName),
        ne(riskThresholdVersions.version, input.version),
      ),
    );
  await executor
    .update(riskThresholdVersions)
    .set({ status: "active", activatedAt: input.at, retiredAt: null })
    .where(eq(riskThresholdVersions.version, input.version));
}

export interface RuleSetVersion {
  version: string;
  contentHash: string;
  ruleCount: number;
  enabledCount: number;
  enforcedCount: number;
  snapshot: Record<string, unknown>[];
}

function toMember(rule: RuleSetVersionRule): RuleSetMember {
  return {
    code: rule.code,
    version: rule.version,
    owner: rule.owner,
    status: rule.status as RuleSetMember["status"],
    createdAt: rule.createdAt,
    enabled: rule.enabled,
    action: rule.action,
    priority: rule.priority,
    condition: rule.condition,
  };
}

/** Deterministic version descriptor for a rule set (no database access). */
export function ruleSetVersionOf(rules: readonly RuleSetVersionRule[]): RuleSetVersion {
  const members = rules.map(toMember);
  const contentHash = ruleSetContentHash(members);
  const snapshot = [...rules]
    .map((rule) => ({
      code: rule.code,
      version: rule.version,
      status: rule.status,
      enabled: rule.enabled,
      action: rule.action,
      priority: rule.priority,
      condition: rule.condition,
    }))
    .sort((a, b) => a.code.localeCompare(b.code));
  return {
    version: `rs_${contentHash.slice(0, 24)}`,
    contentHash,
    ruleCount: rules.length,
    enabledCount: rules.filter((rule) => rule.enabled).length,
    enforcedCount: rules.filter((rule) => rule.enabled && rule.status === "enforced").length,
    snapshot: snapshot as Record<string, unknown>[],
  };
}

/** Record a rule-set version (idempotent) and return its version id. */
export async function ensureRuleSetVersion(
  executor: Executor,
  input: { rules: readonly RuleSetVersionRule[]; createdById?: string | null; at?: Date },
): Promise<RuleSetVersion> {
  const descriptor = ruleSetVersionOf(input.rules);
  const inserted = await executor
    .insert(riskRuleSetVersions)
    .values({
      version: descriptor.version,
      contentHash: descriptor.contentHash,
      ruleCount: descriptor.ruleCount,
      enabledCount: descriptor.enabledCount,
      enforcedCount: descriptor.enforcedCount,
      rules: descriptor.snapshot,
      status: "active",
      createdById: input.createdById ?? null,
      ...(input.at ? { activatedAt: input.at } : {}),
    })
    .onConflictDoNothing({ target: riskRuleSetVersions.version })
    .returning({ id: riskRuleSetVersions.id });
  if (inserted.length > 0) {
    await executor
      .update(riskRuleSetVersions)
      .set({
        status: "retired",
        retiredAt: input.at ?? sql`now()`,
      })
      .where(ne(riskRuleSetVersions.version, descriptor.version));
  }
  return descriptor;
}
