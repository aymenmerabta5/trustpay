import { formatAmountMinor } from "@repo/kernel";
import type { AdminNativeKey } from "@/features/admin-users/messages";
import type {
  BlacklistEntry,
  RiskAmountSnapshot,
  RiskDecision,
  RiskEvent,
  RiskRule,
} from "./types";

/** Pure model for the admin risk screens. No React, routing or network access. */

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

export interface RuleEditorValues {
  action: RiskDecision;
  scoreContribution: string;
  priority: string;
  enabled: boolean;
  fields: Record<string, string>;
}

export const RISK_DECISIONS: readonly RiskDecision[] = ["allow", "challenge", "hold", "block"];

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

export function formatRiskAmount(snapshot: RiskAmountSnapshot, locale: string): string {
  return formatAmountMinor(snapshot.amountMinor, snapshot.currency, locale);
}

/** Cost-model values are major-unit DZD; render them like the web console. */
export function formatDzdMajor(amountDzd: number, locale: string): string {
  return formatRiskAmount({ amountMinor: Math.round(amountDzd * 100), currency: "DZD" }, locale);
}

export function formatEventTime(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function decisionKey(decision: string): AdminNativeKey {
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

export function conditionFieldKey(fieldKey: string): AdminNativeKey {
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

export function blacklistKindKey(kind: BlacklistEntry["kind"] | string): AdminNativeKey {
  switch (kind) {
    case "email":
      return "rules.blacklist.kinds.email";
    case "device":
      return "rules.blacklist.kinds.device";
    case "ip":
      return "rules.blacklist.kinds.ip";
    default:
      return "rules.blacklist.kinds.user";
  }
}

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

export function blacklistEntryKey(entry: BlacklistEntry): string {
  return `${entry.kind}:${entry.value}`;
}

export function queueStatusKey(value: string): AdminNativeKey {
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

export function queueDecisionKey(value: string): AdminNativeKey {
  switch (value) {
    case "block":
      return "queue.decision.block";
    case "review":
      return "queue.decision.review";
    default:
      return "queue.decision.approve";
  }
}

export function dispositionKey(value: string): AdminNativeKey {
  switch (value) {
    case "confirmed_fraud":
      return "queue.disposition.confirmed_fraud";
    case "escalated":
      return "queue.disposition.escalated";
    default:
      return "queue.disposition.legitimate";
  }
}

export function queueActionKey(value: string): AdminNativeKey {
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
    default:
      return "queue.action.import";
  }
}

export function scorerDecisionKey(value: string): AdminNativeKey {
  switch (value) {
    case "block":
      return "scorer.decision.block";
    case "review":
      return "scorer.decision.review";
    default:
      return "scorer.decision.approve";
  }
}

/** Internal cost-sensitive action -> console label (challenge/hold/review are step-ups). */
export function costActionKey(action: string | null): AdminNativeKey {
  switch (action) {
    case "approve":
      return "analystQueue.costActions.approve";
    case "challenge":
      return "analystQueue.costActions.challenge";
    case "hold":
      return "analystQueue.costActions.hold";
    case "block":
      return "analystQueue.costActions.block";
    default:
      return "analystQueue.costActions.review";
  }
}

export function amountBandKey(band: string | null): AdminNativeKey {
  switch (band) {
    case "micro":
      return "analystQueue.costBands.micro";
    case "low":
      return "analystQueue.costBands.low";
    case "medium":
      return "analystQueue.costBands.medium";
    case "high":
      return "analystQueue.costBands.high";
    case "very_high":
      return "analystQueue.costBands.very_high";
    default:
      return "analystQueue.costBands.unknown";
  }
}

export function costItemKey(item: string): AdminNativeKey {
  switch (item) {
    case "review":
      return "analystQueue.costItems.review";
    case "challenge":
      return "analystQueue.costItems.challenge";
    case "hold":
      return "analystQueue.costItems.hold";
    case "block":
      return "analystQueue.costItems.block";
    default:
      return "analystQueue.costItems.approve";
  }
}

/** Console locale (e.g. "ar-DZ") -> customer safety copy locale. */
export function safetyLocaleOf(locale: string): "en" | "fr" | "ar" {
  const base = locale.trim().toLowerCase().split("-")[0];
  if (base === "fr") return "fr";
  if (base === "ar") return "ar";
  return "en";
}

export function parseReasonCodes(raw: string): string[] | undefined {
  const codes = raw
    .split(",")
    .map((code) => code.trim())
    .filter(Boolean);
  return codes.length > 0 ? codes : undefined;
}
