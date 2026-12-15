import { formatAmountMinor } from "@repo/kernel";
import type { RuleEditorValues } from "./schema";
import type { RiskMessageKey } from "./translations";
import type { RiskAmountSnapshot, RiskDecision, RiskEvent, RiskRule } from "./types";

/**
 * Pure model for the risk-admin screens: condition threshold editing,
 * event amount snapshots, and message-key selection. No React, routing,
 * or network access lives here.
 */

/** Editable numeric condition fields per rule type (condition.type). */
export const CONDITION_FIELD_KEYS: Readonly<Record<string, readonly string[]>> = {
  velocity: ["windowMinutes", "maxCount", "maxAmountMinor"],
  amount_threshold: ["thresholdMinor"],
  new_recipient: ["thresholdMinor"],
  structuring: ["thresholdMinor", "lowerBandMinor", "windowMinutes", "minCount"],
  refund_velocity: ["windowMinutes", "maxCount"],
  login_anomaly: ["windowMinutes", "maxFailedLogins"],
  device_mismatch: [],
  blacklist: [],
};

export function ruleTypeOf(rule: Pick<RiskRule, "condition" | "ruleType">): string {
  if (rule.ruleType) return rule.ruleType;
  const type = rule.condition?.["type"];
  return typeof type === "string" && type.trim() ? type.trim() : "unknown";
}

export function editableFieldKeys(
  rule: Pick<RiskRule, "condition" | "ruleType">,
): readonly string[] {
  return CONDITION_FIELD_KEYS[ruleTypeOf(rule)] ?? [];
}

/** Current numeric condition values as editable strings ("" when unset). */
export function conditionEdits(
  condition: Readonly<Record<string, unknown>>,
  fieldKeys: readonly string[],
): Record<string, string> {
  const edits: Record<string, string> = {};
  for (const key of fieldKeys) {
    const value = condition[key];
    edits[key] = typeof value === "number" && Number.isFinite(value) ? String(value) : "";
  }
  return edits;
}

/**
 * Merge edited numeric fields into a condition copy. Non-numeric edits are
 * dropped; unknown condition keys (including blacklist entries) survive.
 */
export function applyConditionEdits(
  condition: Readonly<Record<string, unknown>>,
  edits: Readonly<Record<string, string>>,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...condition };
  for (const [key, raw] of Object.entries(edits)) {
    const value = Number.parseInt(raw.trim(), 10);
    if (Number.isSafeInteger(value)) next[key] = value;
  }
  return next;
}

export function parseWholeNumber(raw: string): number | null {
  const value = Number.parseInt(raw.trim(), 10);
  return Number.isSafeInteger(value) ? value : null;
}

/** Amount snapshot stored on the evaluation event meta (meta.request). */
export function eventAmount(event: RiskEvent): RiskAmountSnapshot | null {
  const request = event.meta?.["request"];
  if (!request || typeof request !== "object" || Array.isArray(request)) return null;
  const record = request as Record<string, unknown>;
  const amountMinor = record["amountMinor"];
  const currency = record["currency"];
  if (typeof amountMinor !== "number" || !Number.isSafeInteger(amountMinor)) return null;
  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) return null;
  return { amountMinor, currency };
}

/** Currency-aware formatting for an integer minor-unit amount of one currency. */
export function formatRiskMoney(amountMinor: number, currency: string, locale: string): string {
  return formatAmountMinor(amountMinor, currency, locale);
}

export function formatRiskAmount(snapshot: RiskAmountSnapshot, locale: string): string {
  return formatRiskMoney(snapshot.amountMinor, snapshot.currency, locale);
}

/** A 0..1 fraction as a one-decimal percentage; "—" when the sample is empty. */
export function formatRatePercent(value: number | null): string {
  return value === null ? "—" : `${(value * 100).toFixed(1)}%`;
}

/** Hours with one decimal; "—" when there is nothing to average. */
export function formatHours(value: number | null): string {
  return value === null ? "—" : value.toFixed(1);
}

export function decisionMessageKey(decision: string): RiskMessageKey {
  switch (decision) {
    case "challenge":
      return "fraud.decisions.challenge";
    case "hold":
      return "fraud.decisions.hold";
    case "block":
      return "fraud.decisions.block";
    default:
      return "fraud.decisions.allow";
  }
}

export function conditionFieldMessageKey(fieldKey: string): RiskMessageKey {
  switch (fieldKey) {
    case "windowMinutes":
      return "rules.fields.windowMinutes";
    case "maxCount":
      return "rules.fields.maxCount";
    case "maxAmountMinor":
      return "rules.fields.maxAmountMinor";
    case "thresholdMinor":
      return "rules.fields.thresholdMinor";
    case "lowerBandMinor":
      return "rules.fields.lowerBandMinor";
    case "minCount":
      return "rules.fields.minCount";
    case "maxFailedLogins":
      return "rules.fields.maxFailedLogins";
    default:
      return "rules.fields.thresholdMinor";
  }
}

export function blacklistKindMessageKey(kind: string): RiskMessageKey {
  switch (kind) {
    case "email":
      return "blacklist.kinds.email";
    case "device":
      return "blacklist.kinds.device";
    case "ip":
      return "blacklist.kinds.ip";
    default:
      return "blacklist.kinds.user";
  }
}

export const RISK_DECISIONS: readonly RiskDecision[] = ["allow", "challenge", "hold", "block"];

/** Initial editor values for a rule (thresholds as editable strings). */
export function ruleToEditorValues(rule: RiskRule): RuleEditorValues {
  const decision = RISK_DECISIONS.includes(rule.action as RiskDecision)
    ? (rule.action as RiskDecision)
    : "hold";
  return {
    action: decision,
    scoreContribution: String(rule.scoreContribution),
    priority: String(rule.priority),
    enabled: rule.enabled,
    fields: conditionEdits(rule.condition ?? {}, editableFieldKeys(rule)),
  };
}

export function formatEventTime(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

// --- C1 QR fraud console message-key selection ---

export function queueStatusMessageKey(value: string): RiskMessageKey {
  switch (value) {
    case "in_review":
      return "queue.status.in_review";
    case "decided":
      return "queue.status.decided";
    case "escalated":
      return "queue.status.escalated";
    case "expired":
      return "queue.status.expired";
    default:
      return "queue.status.pending";
  }
}

export function queueDecisionMessageKey(value: string): RiskMessageKey {
  switch (value) {
    case "block":
      return "queue.decision.block";
    case "review":
      return "queue.decision.review";
    default:
      return "queue.decision.approve";
  }
}

export function dispositionMessageKey(value: string): RiskMessageKey {
  switch (value) {
    case "confirmed_fraud":
      return "queue.disposition.confirmed_fraud";
    case "escalated":
      return "queue.disposition.escalated";
    default:
      return "queue.disposition.legitimate";
  }
}

/** Internal cost-sensitive action -> label (challenge/hold/review are step-ups). */
export function costActionMessageKey(value: string | null): RiskMessageKey {
  switch (value) {
    case "approve":
      return "cost.actions.approve";
    case "challenge":
      return "cost.actions.challenge";
    case "hold":
      return "cost.actions.hold";
    case "block":
      return "cost.actions.block";
    default:
      return "cost.actions.review";
  }
}

/**
 * next-intl locale (e.g. "fr", "ar-DZ") -> customer safety copy locale.
 * Unknown locales fall back to English, matching the safety message resolver.
 */
export function safetyLocaleOf(locale: string): "en" | "fr" | "ar" {
  const base = locale.trim().toLowerCase().split("-")[0];
  if (base === "fr") return "fr";
  if (base === "ar") return "ar";
  return "en";
}

export function amountBandMessageKey(value: string | null): RiskMessageKey {
  switch (value) {
    case "micro":
      return "cost.bands.micro";
    case "low":
      return "cost.bands.low";
    case "medium":
      return "cost.bands.medium";
    case "high":
      return "cost.bands.high";
    case "very_high":
      return "cost.bands.very_high";
    default:
      return "cost.bands.unknown";
  }
}

export function costItemMessageKey(value: string): RiskMessageKey {
  switch (value) {
    case "review":
      return "cost.items.review";
    case "challenge":
      return "cost.items.challenge";
    case "hold":
      return "cost.items.hold";
    case "block":
      return "cost.items.block";
    default:
      return "cost.items.approve";
  }
}

export function queueActionMessageKey(value: string): RiskMessageKey {
  switch (value) {
    case "claim":
      return "queue.action.claim";
    case "assign":
      return "queue.action.assign";
    case "release":
      return "queue.action.release";
    case "set_disposition":
      return "queue.action.set_disposition";
    case "escalate":
      return "queue.action.escalate";
    case "reopen":
      return "queue.action.reopen";
    case "override":
      return "queue.action.override";
    case "expire":
      return "queue.action.expire";
    case "rescore":
      return "queue.action.rescore";
    default:
      return "queue.action.import";
  }
}
