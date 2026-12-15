// Rule promotion lifecycle for the risk rules engine.
//
// A rule version moves draft -> shadow -> enforced -> retired. Evaluation is
// deliberately conservative:
//   - draft, retired and expired versions are neither enforced nor recorded;
//   - shadow versions (or an enforced version still inside its shadow window)
//     are recorded for analysis but never enforced;
//   - an enforced version without the required test reference / backtest
//     evidence is downgraded to shadow with a reason, never silently enforced.
//
// Pure module: no `server-only`, database, or network imports.

import { createHash } from "node:crypto";

import { parseInstant as toInstant } from "../instant";

export type RuleStatus = "draft" | "shadow" | "enforced" | "retired";

export interface RuleVersion {
  code: string;
  version: number;
  owner: string;
  status: RuleStatus;
  createdAt: Date | string;
  expiresAt?: Date | string | null;
  shadowUntil?: Date | string | null;
  testRef?: string | null;
  backtest?: { precision?: number; recall?: number; evaluatedAt?: Date | string | null } | null;
}

export interface RuleEvaluation {
  effective: RuleStatus;
  enforced: boolean;
  recorded: boolean;
  reasons: string[];
}

export interface RuleLifecycleOptions {
  /** Require a non-empty `testRef` before enforcing. Defaults to true. */
  requireTest?: boolean;
  /** Require backtest evidence (precision or recall) before enforcing. Defaults to true. */
  requireBacktest?: boolean;
}

const RULE_STATUSES: readonly RuleStatus[] = ["draft", "shadow", "enforced", "retired"];

function hasText(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function parseInstant(value: Date | string, field: string): number {
  try {
    return toInstant(value).getTime();
  } catch {
    throw new TypeError(`${field} must be a valid Date or ISO-8601 string`);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function assertMetric(value: number | undefined, field: string): void {
  if (value === undefined) return;
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`backtest.${field} must be a number between 0 and 1`);
  }
}

function assertRuleShape(rule: RuleVersion): void {
  if (!rule || typeof rule !== "object") throw new TypeError("rule must be an object");
  if (!hasText(rule.code)) throw new TypeError("rule.code must be a non-empty string");
  if (!Number.isInteger(rule.version) || rule.version < 1) {
    throw new RangeError(`rule ${rule.code}: version must be a positive integer`);
  }
  if (!hasText(rule.owner))
    throw new TypeError(`rule ${rule.code}: owner must be a non-empty string`);
  if (!RULE_STATUSES.includes(rule.status)) {
    throw new TypeError(`rule ${rule.code}: unknown status "${String(rule.status)}"`);
  }
  parseInstant(rule.createdAt, `rule ${rule.code}: createdAt`);
  if (rule.expiresAt !== undefined && rule.expiresAt !== null) {
    parseInstant(rule.expiresAt, `rule ${rule.code}: expiresAt`);
  }
  if (rule.shadowUntil !== undefined && rule.shadowUntil !== null) {
    parseInstant(rule.shadowUntil, `rule ${rule.code}: shadowUntil`);
  }
  if (rule.testRef !== undefined && rule.testRef !== null && typeof rule.testRef !== "string") {
    throw new TypeError(`rule ${rule.code}: testRef must be a string when provided`);
  }
  if (rule.backtest !== undefined && rule.backtest !== null) {
    const backtest: unknown = rule.backtest;
    if (!isPlainObject(backtest)) {
      throw new TypeError(`rule ${rule.code}: backtest must be a plain object when provided`);
    }
    assertMetric(rule.backtest.precision, "precision");
    assertMetric(rule.backtest.recall, "recall");
    if (rule.backtest.evaluatedAt !== undefined && rule.backtest.evaluatedAt !== null) {
      parseInstant(rule.backtest.evaluatedAt, `rule ${rule.code}: backtest.evaluatedAt`);
    }
  }
}

function hasBacktestEvidence(backtest: RuleVersion["backtest"]): boolean {
  if (backtest === undefined || backtest === null) return false;
  return backtest.precision !== undefined || backtest.recall !== undefined;
}

/**
 * Resolve one rule version at `now`.
 *
 * Precedence: shape validation, then draft/retired, then expiry (an expired
 * version is effectively retired and not recorded), then shadow (explicit
 * status or an open shadow window), then the enforcement evidence gates.
 * `effective` is the status the engine should act on; `recorded` says whether
 * evaluations are logged for shadow analysis.
 */
export function evaluateRuleLifecycle(
  rule: RuleVersion,
  now: Date | string,
  options?: RuleLifecycleOptions,
): RuleEvaluation {
  assertRuleShape(rule);
  const nowMs = parseInstant(now, "now");
  const requireTest = options?.requireTest ?? true;
  const requireBacktest = options?.requireBacktest ?? true;

  if (rule.status === "draft") {
    return {
      effective: "draft",
      enforced: false,
      recorded: false,
      reasons: ["draft rule: not evaluated"],
    };
  }
  if (rule.status === "retired") {
    return {
      effective: "retired",
      enforced: false,
      recorded: false,
      reasons: ["retired rule: not evaluated"],
    };
  }

  if (rule.expiresAt !== undefined && rule.expiresAt !== null) {
    const expiresAtMs = parseInstant(rule.expiresAt, `rule ${rule.code}: expiresAt`);
    if (expiresAtMs <= nowMs) {
      return {
        effective: "retired",
        enforced: false,
        recorded: false,
        reasons: [`expired at ${new Date(expiresAtMs).toISOString()}: not evaluated`],
      };
    }
  }

  if (rule.status === "shadow") {
    const reasons = ["shadow rule: evaluated and recorded, never enforced"];
    if (rule.shadowUntil !== undefined && rule.shadowUntil !== null) {
      const shadowUntilMs = parseInstant(rule.shadowUntil, `rule ${rule.code}: shadowUntil`);
      reasons.push(
        shadowUntilMs > nowMs
          ? `shadow window open until ${new Date(shadowUntilMs).toISOString()}`
          : `shadow window elapsed at ${new Date(shadowUntilMs).toISOString()}: awaiting promotion`,
      );
    }
    return { effective: "shadow", enforced: false, recorded: true, reasons };
  }

  // status === "enforced"
  if (rule.shadowUntil !== undefined && rule.shadowUntil !== null) {
    const shadowUntilMs = parseInstant(rule.shadowUntil, `rule ${rule.code}: shadowUntil`);
    if (shadowUntilMs > nowMs) {
      return {
        effective: "shadow",
        enforced: false,
        recorded: true,
        reasons: [
          `shadow window open until ${new Date(shadowUntilMs).toISOString()}: not enforced`,
        ],
      };
    }
  }

  const reasons: string[] = [];
  if (requireTest && !hasText(rule.testRef)) {
    reasons.push("enforced rule downgraded to shadow: missing test reference");
  }
  if (requireBacktest && !hasBacktestEvidence(rule.backtest)) {
    reasons.push("enforced rule downgraded to shadow: missing backtest evidence");
  }
  if (reasons.length > 0) {
    return { effective: "shadow", enforced: false, recorded: true, reasons };
  }

  return {
    effective: "enforced",
    enforced: true,
    recorded: true,
    reasons: ["enforced: promotion requirements satisfied"],
  };
}

// ---------------------------------------------------------------------------
// Rule-set level lifecycle and safety guard.
// ---------------------------------------------------------------------------

/** A `risk_rules` row projected onto the lifecycle contract. */
export interface RuleSetMember extends RuleVersion {
  enabled?: boolean;
  action?: string;
  priority?: number;
  condition?: Readonly<Record<string, unknown>>;
}

export interface RuleSetEvaluation {
  enforced: RuleSetMember[];
  shadowed: RuleSetMember[];
  excluded: RuleSetMember[];
  /** Lifecycle reasons per rule code. */
  reasons: Record<string, string[]>;
  status: "ok" | "empty" | "all_disabled" | "all_shadowed";
}

function ruleIsEnabled(rule: RuleSetMember): boolean {
  return rule.enabled !== false;
}

/**
 * Resolve a whole rule set at `now`: disabled rows are excluded, then each
 * enabled row goes through `evaluateRuleLifecycle`. Only "enforced" rows may
 * affect a decision; "shadow" rows are returned so the engine can record what
 * they would have done without acting on it.
 */
export function evaluateRuleSet(
  rules: readonly RuleSetMember[],
  now: Date | string,
  options?: RuleLifecycleOptions,
): RuleSetEvaluation {
  const enforced: RuleSetMember[] = [];
  const shadowed: RuleSetMember[] = [];
  const excluded: RuleSetMember[] = [];
  const reasons: Record<string, string[]> = {};
  for (const rule of rules) {
    if (!ruleIsEnabled(rule)) {
      excluded.push(rule);
      reasons[rule.code] = ["disabled: not evaluated"];
      continue;
    }
    const evaluation = evaluateRuleLifecycle(rule, now, options);
    reasons[rule.code] = evaluation.reasons;
    if (evaluation.enforced) enforced.push(rule);
    else if (evaluation.recorded) shadowed.push(rule);
    else excluded.push(rule);
  }
  const status: RuleSetEvaluation["status"] =
    rules.length === 0
      ? "empty"
      : rules.every((rule) => !ruleIsEnabled(rule))
        ? "all_disabled"
        : enforced.length === 0 && shadowed.length > 0
          ? "all_shadowed"
          : "ok";
  return { enforced, shadowed, excluded, reasons, status };
}

export type RuleSetGuard =
  | { safe: true; reason: null }
  | { safe: false; decision: "hold"; reason: string };

/**
 * Last line of defence: an empty or fully disabled/shadowed rule set must
 * never silently allow a payment. The engine turns a hold into a manual
 * review instead of an approval.
 */
export function guardRuleSet(summary: { configured: number; enforced: number }): RuleSetGuard {
  if (!Number.isFinite(summary.configured) || !Number.isFinite(summary.enforced)) {
    throw new RangeError("configured and enforced counts must be finite numbers");
  }
  if (summary.configured <= 0) {
    return { safe: false, decision: "hold", reason: "risk_rule_set_empty" };
  }
  if (summary.enforced <= 0) {
    return { safe: false, decision: "hold", reason: "risk_rule_set_no_enforced_rules" };
  }
  return { safe: true, reason: null };
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => stableJson(item)).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * Content hash of a rule set. Any material change (version, status, enabled
 * flag, action, priority or condition) produces a new version string, so a
 * decision can be replayed against the exact policy that produced it.
 */
export function ruleSetContentHash(rules: readonly RuleSetMember[]): string {
  const snapshot = [...rules]
    .map((rule) => ({
      code: rule.code,
      version: rule.version,
      status: rule.status,
      enabled: ruleIsEnabled(rule),
      action: rule.action ?? null,
      priority: rule.priority ?? null,
      condition: rule.condition ?? null,
    }))
    .sort((a, b) => a.code.localeCompare(b.code));
  return createHash("sha256").update(stableJson(snapshot), "utf8").digest("hex");
}
