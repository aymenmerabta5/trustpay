import "server-only";

import type { RiskActor, RiskEvaluationRequest } from "../ledger/contracts";
import type { RiskDecisionValue } from "./pure";

export type { RiskActor, RiskDecisionValue };

export interface RiskRuleRecord {
  id: string;
  code: string;
  name: string;
  description: string | null;
  scope: string;
  condition: Record<string, unknown>;
  ruleType: string;
  action: string;
  scoreContribution: number;
  enabled: boolean;
  priority: number;
  /** Governance metadata (owner/version/status/expiry/shadow/test evidence). */
  owner: string;
  version: number;
  status: string;
  expiresAt: Date | null;
  shadowUntil: Date | null;
  testRef: string | null;
  backtest: Record<string, unknown> | null;
  killedAt: Date | null;
  killReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RiskEventRecord {
  id: string;
  subjectType: string;
  subjectId: string | null;
  userId: string | null;
  ruleId: string | null;
  decision: string;
  score: number;
  ruleHits: readonly { ruleCode: string; scoreContribution: number; decision?: string }[];
  reason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  meta: Record<string, unknown>;
  createdAt: Date;
}

export interface RiskPage<T> {
  items: T[];
  nextCursor: string | null;
}

export interface RiskAnalyticsTotals {
  total: number;
  allow: number;
  challenge: number;
  hold: number;
  block: number;
  pendingReview: number;
}

export interface RiskAnalyticsPoint {
  /** UTC calendar day, `YYYY-MM-DD`. */
  date: string;
  allow: number;
  challenge: number;
  hold: number;
  block: number;
}

export interface RiskRuleInsight {
  ruleCode: string;
  count: number;
  block: number;
  hold: number;
}

/** Step-up OTP challenge intents by lifecycle status in the analytics window. */
export interface RiskChallengeOutcomes {
  pending: number;
  consumed: number;
  expired: number;
  locked: number;
}

/** Most frequent decline reasons recorded on risk events in the window. */
export interface RiskReasonInsight {
  reason: string;
  count: number;
}

export interface RiskAnalytics {
  days: number;
  totals: RiskAnalyticsTotals;
  series: RiskAnalyticsPoint[];
  topRules: RiskRuleInsight[];
  challengeOutcomes: RiskChallengeOutcomes;
  topReasons: RiskReasonInsight[];
  recent: RiskEventRecord[];
}

export interface CreateRuleInput {
  code: string;
  name: string;
  description?: string | null;
  scope: string;
  condition?: Record<string, unknown>;
  action: RiskDecisionValue;
  scoreContribution?: number;
  priority?: number;
  /** Governance metadata. Defaults: owner risk@trustpay.dz, status enforced. */
  owner?: string;
  status?: "draft" | "shadow" | "enforced" | "retired";
  expiresAt?: Date | string | null;
  shadowUntil?: Date | string | null;
  testRef?: string | null;
  backtest?: Record<string, unknown> | null;
}

export interface UpdateRuleInput {
  ruleId: string;
  name?: string;
  description?: string | null;
  scope?: string;
  condition?: Record<string, unknown>;
  action?: RiskDecisionValue;
  scoreContribution?: number;
  enabled?: boolean;
  priority?: number;
  owner?: string;
  status?: "draft" | "shadow" | "enforced" | "retired";
  expiresAt?: Date | string | null;
  shadowUntil?: Date | string | null;
  testRef?: string | null;
  backtest?: Record<string, unknown> | null;
}

export type ReviewDecision = "allow" | "block" | "dismiss";

export type BlacklistKind = "user" | "email" | "device" | "ip";

export interface BlacklistEntry {
  kind: BlacklistKind;
  value: string;
}

/**
 * Serializable resume payload for a step-up challenge. After OTP success the
 * intent is consumed exactly once; `ledger_post` / `hold_release` payloads are
 * executed by the dependency ledger, `payment` / `generic` payloads are left
 * for the owning slice (A04/A05) to resume after checking the intent status.
 */
export type ChallengePayload =
  | {
      type: "ledger_post";
      kind: string;
      currency: string;
      idempotencyKey: string;
      entries: readonly {
        walletId: string;
        amountMinor: number;
        currency: string;
        kind?: string;
      }[];
    }
  | { type: "hold_release"; holdId: string }
  | {
      type: "payment";
      subjectType?: string;
      subjectId?: string;
      referenceType?: string;
      referenceId?: string;
    }
  | { type: "generic"; [key: string]: unknown };

export interface ChallengeIntentRecord {
  challengeId: string;
  status: "pending" | "consumed" | "expired" | "locked";
  decision: string;
  score: number;
  reason: string | null;
  subjectType: string;
  subjectId: string | null;
  userId: string | null;
  amountMinor: number | null;
  currency: string | null;
  payload: Record<string, unknown>;
  expiresAt: Date | null;
  createdAt: Date;
}

export interface EvaluateRiskRequest extends RiskEvaluationRequest {
  /** Optional payment/subject reference stored on the risk event. */
  subjectId?: string | null;
  walletId?: string | null;
}

export interface RiskEvaluationResult {
  decision: RiskDecisionValue;
  score: number;
  ruleHits: readonly { ruleCode: string; scoreContribution: number; decision?: string }[];
  reason: string | null;
  eventId: string | null;
  /** True when the decision was produced by a degraded (bounded) path. */
  degraded?: boolean;
  /** Scoring mode actually used: full, rules_only or fail_closed. */
  mode?: "full" | "rules_only" | "fail_closed";
}
