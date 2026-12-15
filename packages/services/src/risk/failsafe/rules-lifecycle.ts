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
