// Pure risk evaluation. No `server-only`, DB, or network imports so this
// module is directly `bun test`-able (same pattern as ledger/pure.ts).
//
// Rule model: a `risk_rules` row carries `code`, `scope`, `action`
// (allow|challenge|hold|block), `scoreContribution`, `priority` (lower =
// evaluated/wins ties first) and a `condition` jsonb:
//   { "type": "velocity"|"amount_threshold"|"new_recipient"|"blacklist"|
//             "structuring"|"device_mismatch"|"refund_velocity"|"login_anomaly",
//     ...type-specific thresholds }
// Unknown rule types are skipped (never hit) so new types can land in the
// evaluator without breaking stored rules.
//
// Decision precedence is fixed: block > hold > challenge > allow. Priority
// only breaks ties between rules producing the same decision.

export type RiskDecisionValue = "allow" | "challenge" | "hold" | "block";

export const RISK_DECISION_PRECEDENCE: Record<RiskDecisionValue, number> = {
  allow: 0,
  challenge: 1,
  hold: 2,
  block: 3,
};

export type RiskRuleType =
  | "velocity"
  | "amount_threshold"
  | "new_recipient"
  | "blacklist"
  | "structuring"
  | "device_mismatch"
  | "refund_velocity"
  | "login_anomaly";

export interface RiskRuleLike {
  id?: string;
  code: string;
  scope: string;
  action: string;
  scoreContribution: number;
  enabled: boolean;
  priority: number;
  condition: Readonly<Record<string, unknown>>;
}

export interface RiskRequestLike {
  action: string;
  actorUserId?: string | null;
  counterpartyUserId?: string | null;
  actorEmail?: string | null;
  counterpartyEmail?: string | null;
  currency: string;
  amountMinor: number;
  ipAddress?: string | null;
  userAgent?: string | null;
  deviceId?: string | null;
  meta?: Readonly<Record<string, unknown>>;
}

export interface RecentPaymentLike {
  amountMinor: number;
  createdAt: Date;
}

export interface RiskSignals {
  /** Prior payments by the actor (any counterparty), newest first or last. */
  recentPayments: readonly RecentPaymentLike[];
  /** Prior payments from actor to this counterparty (any time). */
  priorPaymentCountToCounterparty: number;
  /** Counterparty is in the actor's contacts (trusted or not). */
  isKnownContact: boolean;
  /** Prior refund requests by the actor. */
  recentRefunds: readonly RecentPaymentLike[];
  /** Failed logins in the window, including the current attempt when the caller counts it. */
  failedLoginCount: number;
  /** Session history exists and this ip/user-agent/device matches none of it. */
  deviceIsNew: boolean;
  actorBanned: boolean;
  counterpartyBanned: boolean;
}

export interface RiskRuleHitInternal {
  ruleId: string | null;
  ruleCode: string;
  ruleType: string;
  scoreContribution: number;
  decision: RiskDecisionValue;
  priority: number;
}

export interface RiskEvaluationInternal {
  decision: RiskDecisionValue;
  score: number;
  ruleHits: RiskRuleHitInternal[];
  /** Winning rule code (highest precedence, then lowest priority), or null. */
  reason: string | null;
}

export function ruleTypeOf(rule: RiskRuleLike): string {
  const type = rule.condition["type"];
  return typeof type === "string" && type.trim() ? type.trim() : "unknown";
}

const PAYMENT_ACTIONS = new Set([
  "transfer",
  "checkout",
  "topup",
  "withdrawal",
  "withdraw",
  "refund",
  "recurring",
  "payout",
  "request_payment",
  "payment",
]);

export function scopeMatchesAction(scope: string, action: string): boolean {
  const normalizedScope = scope.trim().toLowerCase();
  const normalizedAction = action.trim().toLowerCase();
  if (normalizedScope === "" || normalizedScope === "*" || normalizedScope === "all") return true;
  if (normalizedScope === normalizedAction) return true;
  if (
    (normalizedScope === "payment" || normalizedScope === "payments") &&
    PAYMENT_ACTIONS.has(normalizedAction)
  ) {
    return true;
  }
  if (normalizedScope === "money_movement" && PAYMENT_ACTIONS.has(normalizedAction)) return true;
  return false;
}

function num(condition: Readonly<Record<string, unknown>>, key: string, fallback: number): number {
  const value = condition[key];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function strList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === "string" && item.trim()) out.push(item.trim());
  }
  return out;
}

interface BlacklistEntryLike {
  kind: string;
  value: string;
}

function blacklistEntries(condition: Readonly<Record<string, unknown>>): BlacklistEntryLike[] {
  const raw = condition["entries"];
  if (!Array.isArray(raw)) return [];
  const out: BlacklistEntryLike[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const kind = (item as BlacklistEntryLike).kind;
    const value = (item as BlacklistEntryLike).value;
    if (typeof kind === "string" && typeof value === "string" && value.trim()) {
      out.push({ kind: kind.trim().toLowerCase(), value: value.trim() });
    }
  }
  return out;
}

function withinWindow(createdAt: Date, windowMinutes: number, now: Date): boolean {
  if (windowMinutes <= 0) return true;
  const start = now.getTime() - windowMinutes * 60_000;
  return createdAt.getTime() >= start && createdAt.getTime() <= now.getTime() + 60_000;
}

function metaBool(request: RiskRequestLike, key: string): boolean | null {
  const value = request.meta?.[key];
  return typeof value === "boolean" ? value : null;
}

function metaNum(request: RiskRequestLike, key: string): number | null {
  const value = request.meta?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Evaluate one rule. Boundary semantics (tested):
 * - velocity / refund_velocity: fires when (prior in window + current) >= maxCount.
 * - amount_threshold / new_recipient: fires when amountMinor >= thresholdMinor.
 * - structuring: fires when sub-threshold-band payments in window (incl. current) >= minCount.
 * - login_anomaly: fires when failedLoginCount >= maxFailedLogins.
 */
export function ruleFires(
  rule: RiskRuleLike,
  request: RiskRequestLike,
  signals: RiskSignals,
  now: Date,
): boolean {
  const condition = rule.condition;
  switch (ruleTypeOf(rule)) {
    case "velocity": {
      const windowMinutes = num(condition, "windowMinutes", 10);
      const maxCount = num(condition, "maxCount", 10);
      const maxAmountMinor = num(condition, "maxAmountMinor", 0);
      const recent = signals.recentPayments.filter((p) =>
        withinWindow(p.createdAt, windowMinutes, now),
      );
      const countHit = recent.length + 1 >= maxCount;
      const amountHit =
        maxAmountMinor > 0 &&
        recent.reduce((sum, p) => sum + p.amountMinor, 0) + request.amountMinor >= maxAmountMinor;
      return countHit || amountHit;
    }
    case "amount_threshold": {
      const thresholdMinor = num(condition, "thresholdMinor", Number.MAX_SAFE_INTEGER);
      return request.amountMinor >= thresholdMinor;
    }
    case "new_recipient": {
      const thresholdMinor = num(condition, "thresholdMinor", 50_000);
      const metaNew = metaBool(request, "isNewRecipient");
      const isNew =
        metaNew ??
        (request.counterpartyUserId != null &&
          signals.priorPaymentCountToCounterparty === 0 &&
          !signals.isKnownContact);
      return isNew && request.amountMinor >= thresholdMinor;
    }
    case "blacklist": {
      if (signals.actorBanned || signals.counterpartyBanned) return true;
      const emails = [request.actorEmail, request.counterpartyEmail]
        .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
        .map((v) => v.trim().toLowerCase());
      const userIds = [request.actorUserId, request.counterpartyUserId].filter(
        (v): v is string => typeof v === "string" && v.trim().length > 0,
      );
      for (const entry of blacklistEntries(condition)) {
        const value = entry.value.toLowerCase();
        if (entry.kind === "user" && userIds.includes(entry.value)) return true;
        if (entry.kind === "email" && emails.includes(value)) return true;
        if (entry.kind === "device" && request.deviceId != null && request.deviceId === entry.value)
          return true;
        if (entry.kind === "ip" && request.ipAddress != null && request.ipAddress === entry.value)
          return true;
      }
      // Legacy/alternate config shape: flat string lists.
      if (strList(condition["userIds"]).some((v) => userIds.includes(v))) return true;
      if (strList(condition["emails"]).some((v) => emails.includes(v.toLowerCase()))) return true;
      if (strList(condition["deviceIds"]).some((v) => v === request.deviceId)) return true;
      if (strList(condition["ipAddresses"]).some((v) => v === request.ipAddress)) return true;
      return false;
    }
    case "structuring": {
      const thresholdMinor = num(condition, "thresholdMinor", 100_000);
      const lowerBandMinor = num(condition, "lowerBandMinor", Math.floor(thresholdMinor * 0.9));
      const windowMinutes = num(condition, "windowMinutes", 60);
      const minCount = num(condition, "minCount", 5);
      const inBand = (amount: number) => amount >= lowerBandMinor && amount < thresholdMinor;
      const recentInBand = signals.recentPayments.filter(
        (p) => inBand(p.amountMinor) && withinWindow(p.createdAt, windowMinutes, now),
      );
      const count = recentInBand.length + (inBand(request.amountMinor) ? 1 : 0);
      const aggregate =
        recentInBand.reduce((sum, p) => sum + p.amountMinor, 0) +
        (inBand(request.amountMinor) ? request.amountMinor : 0);
      return count >= minCount && aggregate >= thresholdMinor;
    }
    case "device_mismatch": {
      const metaNew = metaBool(request, "newDevice");
      return metaNew ?? signals.deviceIsNew;
    }
    case "refund_velocity": {
      const windowMinutes = num(condition, "windowMinutes", 60);
      const maxCount = num(condition, "maxCount", 5);
      const recent = signals.recentRefunds.filter((p) =>
        withinWindow(p.createdAt, windowMinutes, now),
      );
      return recent.length + 1 >= maxCount;
    }
    case "login_anomaly": {
      const maxFailedLogins = num(condition, "maxFailedLogins", 10);
      const windowMinutes = num(condition, "windowMinutes", 60);
      void windowMinutes; // windowing is applied when signals are gathered
      const fromMeta = metaNum(request, "failedLoginCount");
      const failed = fromMeta ?? signals.failedLoginCount;
      return failed >= maxFailedLogins;
    }
    default:
      return false;
  }
}

function normalizeDecision(action: string): RiskDecisionValue {
  const value = action.trim().toLowerCase();
  if (value === "challenge" || value === "hold" || value === "block") return value;
  return "allow";
}

/** Pure evaluation: disabled rules and out-of-scope rules never hit. */
export function evaluateRules(input: {
  rules: readonly RiskRuleLike[];
  request: RiskRequestLike;
  signals: RiskSignals;
  now?: Date;
}): RiskEvaluationInternal {
  const now = input.now ?? new Date();
  const hits: RiskRuleHitInternal[] = [];
  for (const rule of input.rules) {
    if (!rule.enabled) continue;
    if (!scopeMatchesAction(rule.scope, input.request.action)) continue;
    if (!ruleFires(rule, input.request, input.signals, now)) continue;
    const decision = normalizeDecision(rule.action);
    hits.push({
      ruleId: rule.id ?? null,
      ruleCode: rule.code,
      ruleType: ruleTypeOf(rule),
      scoreContribution: rule.scoreContribution,
      decision,
      priority: rule.priority,
    });
  }
  hits.sort((a, b) => {
    const byDecision = RISK_DECISION_PRECEDENCE[b.decision] - RISK_DECISION_PRECEDENCE[a.decision];
    if (byDecision !== 0) return byDecision;
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.ruleCode.localeCompare(b.ruleCode);
  });
  const winner = hits[0];
  return {
    decision: winner?.decision ?? "allow",
    score: hits.reduce((sum, hit) => sum + hit.scoreContribution, 0),
    ruleHits: hits,
    reason: winner?.ruleCode ?? null,
  };
}

/** Default rule set (kept in sync with packages/database/src/seed/risk.ts). */
export const DEFAULT_RISK_RULES: readonly {
  code: string;
  name: string;
  description: string;
  scope: string;
  condition: Record<string, unknown>;
  action: RiskDecisionValue;
  scoreContribution: number;
  priority: number;
}[] = [
  {
    code: "blacklist_global",
    name: "Blacklist",
    description: "Blocked users, emails, devices and IPs (seeded with the attacker persona).",
    scope: "*",
    condition: {
      type: "blacklist",
      entries: [
        { kind: "user", value: "trustpay_attacker" },
        { kind: "email", value: "attacker@trustpay.test" },
      ],
    },
    action: "block",
    scoreContribution: 100,
    priority: 1,
  },
  {
    code: "login_anomaly_lockout",
    name: "Login anomaly lockout",
    description: "10 failed logins in 60 minutes blocks the attempt (credential stuffing).",
    scope: "login",
    condition: { type: "login_anomaly", windowMinutes: 60, maxFailedLogins: 10 },
    action: "block",
    scoreContribution: 100,
    priority: 5,
  },
  {
    code: "structuring_hold",
    name: "Structuring hold",
    description:
      "5+ payments in the $900.00-$999.99 band within 60 minutes (just under the $1,000.00 reporting threshold) are held for review.",
    scope: "payment",
    condition: {
      type: "structuring",
      thresholdMinor: 100_000,
      lowerBandMinor: 90_000,
      windowMinutes: 60,
      minCount: 5,
    },
    action: "hold",
    scoreContribution: 80,
    priority: 10,
  },
  {
    code: "velocity_hold",
    name: "Velocity hold",
    description: "The 10th payment within 10 minutes by one actor is held for review.",
    scope: "payment",
    condition: { type: "velocity", windowMinutes: 10, maxCount: 10 },
    action: "hold",
    scoreContribution: 60,
    priority: 20,
  },
  {
    code: "new_recipient_hold",
    name: "New recipient hold",
    description:
      "First payment to a counterparty who is not a contact, of $500.00 or more, is held (phishing-payout defense).",
    scope: "payment",
    condition: { type: "new_recipient", thresholdMinor: 50_000 },
    action: "hold",
    scoreContribution: 50,
    priority: 30,
  },
  {
    code: "refund_velocity_hold",
    name: "Refund velocity hold",
    description: "The 5th refund request within 60 minutes by one actor is held for review.",
    scope: "refund",
    condition: { type: "refund_velocity", windowMinutes: 60, maxCount: 5 },
    action: "hold",
    scoreContribution: 60,
    priority: 40,
  },
  {
    code: "device_mismatch_challenge",
    name: "Device mismatch challenge",
    description: "A new device/IP for the actor requires a step-up OTP challenge.",
    scope: "*",
    condition: { type: "device_mismatch" },
    action: "challenge",
    scoreContribution: 40,
    priority: 50,
  },
  {
    code: "amount_threshold_challenge",
    name: "Large amount challenge",
    description: "Payments of $2,000.00 or more require a step-up OTP challenge.",
    scope: "payment",
    condition: { type: "amount_threshold", thresholdMinor: 200_000 },
    action: "challenge",
    scoreContribution: 40,
    priority: 60,
  },
];
