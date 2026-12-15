// Code-side governance registry for the built-in rule set.
//
// `DEFAULT_RISK_RULES` is the fallback policy used when the database has no
// rules. Every built-in rule needs the same governance fields the database rows
// carry (owner, version, status, test reference) so a rule can be audited no
// matter where it came from. The seed keeps its own copy in sync; this registry
// is the single source of truth for the code defaults and is checked by tests.

import { DEFAULT_RISK_RULES } from "../pure";
import type { RuleSetMember, RuleStatus } from "./rules-lifecycle";

export interface RuleGovernanceMetadata {
  owner: string;
  version: number;
  status: RuleStatus;
  /** Test that proves the rule (file#describe). */
  testRef: string;
  /** Shadow window for the next material version, in minutes. */
  shadowMinutes: number;
}

export const DEFAULT_RULE_GOVERNANCE: Readonly<Record<string, RuleGovernanceMetadata>> =
  Object.freeze({
    blacklist_global: {
      owner: "risk@trustpay.dz",
      version: 1,
      status: "enforced",
      testRef: "packages/services/tests/risk.test.ts#blacklist",
      shadowMinutes: 0,
    },
    login_anomaly_lockout: {
      owner: "risk@trustpay.dz",
      version: 1,
      status: "enforced",
      testRef: "packages/services/tests/risk.test.ts#login_anomaly",
      shadowMinutes: 0,
    },
    structuring_hold: {
      owner: "risk@trustpay.dz",
      version: 1,
      status: "enforced",
      testRef: "packages/services/tests/risk.test.ts#structuring",
      shadowMinutes: 0,
    },
    velocity_hold: {
      owner: "risk@trustpay.dz",
      version: 1,
      status: "enforced",
      testRef: "packages/services/tests/risk.test.ts#velocity",
      shadowMinutes: 0,
    },
    new_recipient_hold: {
      owner: "risk@trustpay.dz",
      version: 1,
      status: "enforced",
      testRef: "packages/services/tests/risk.test.ts#new_recipient",
      shadowMinutes: 0,
    },
    refund_velocity_hold: {
      owner: "risk@trustpay.dz",
      version: 1,
      status: "enforced",
      testRef: "packages/services/tests/risk.test.ts#refund_velocity",
      shadowMinutes: 0,
    },
    device_mismatch_challenge: {
      owner: "risk@trustpay.dz",
      version: 1,
      status: "enforced",
      testRef: "packages/services/tests/risk.test.ts#device_mismatch",
      shadowMinutes: 0,
    },
    amount_threshold_challenge: {
      owner: "risk@trustpay.dz",
      version: 1,
      status: "enforced",
      testRef: "packages/services/tests/risk.test.ts#amount_threshold",
      shadowMinutes: 0,
    },
  });

/** Built-in rule codes that have no governance metadata (must stay empty). */
export function ungovernedDefaultRuleCodes(): string[] {
  return DEFAULT_RISK_RULES.filter((rule) => !DEFAULT_RULE_GOVERNANCE[rule.code]).map(
    (rule) => rule.code,
  );
}

/** Governance metadata that no longer matches a built-in rule code. */
export function orphanGovernanceCodes(): string[] {
  const codes = new Set(DEFAULT_RISK_RULES.map((rule) => rule.code));
  return Object.keys(DEFAULT_RULE_GOVERNANCE).filter((code) => !codes.has(code));
}

/**
 * The built-in rule set as lifecycle members at `now`. With a zero shadow
 * window these resolve to their declared status; a positive window makes a
 * newly edited version shadow-only until it elapses.
 */
export function defaultRuleSetMembers(now: Date = new Date()): RuleSetMember[] {
  return DEFAULT_RISK_RULES.map((rule) => {
    const governance = DEFAULT_RULE_GOVERNANCE[rule.code];
    return {
      code: rule.code,
      version: governance?.version ?? 1,
      owner: governance?.owner ?? "risk@trustpay.dz",
      status: governance?.status ?? "enforced",
      createdAt: new Date(0),
      shadowUntil:
        governance && governance.shadowMinutes > 0
          ? new Date(now.getTime() + governance.shadowMinutes * 60_000)
          : null,
      testRef: governance?.testRef ?? null,
      backtest: null,
      enabled: true,
      action: rule.action,
      priority: rule.priority,
      condition: rule.condition,
    };
  });
}
