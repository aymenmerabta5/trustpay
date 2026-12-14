import { exponentForCurrency } from "@repo/kernel";

/** Pure view model for the attack lab. No React, routing, or network access. */

export type LabScenarioCode =
  | "baseline"
  | "card_testing"
  | "account_takeover"
  | "phishing_payout"
  | "structuring"
  | "velocity_fraud"
  | "refund_abuse"
  | "chargeback_abuse"
  | "merchant_collusion"
  | "credential_stuffing";

export const LAB_SCENARIO_CODES: readonly LabScenarioCode[] = [
  "baseline",
  "card_testing",
  "account_takeover",
  "phishing_payout",
  "structuring",
  "velocity_fraud",
  "refund_abuse",
  "chargeback_abuse",
  "merchant_collusion",
  "credential_stuffing",
] as const;

export interface LabScenario {
  code: LabScenarioCode;
  label: string;
  description: string;
  expectedDefense: string;
}

export type LabMetaValue = string | number | boolean | null;
export type LabMetaRecord = Record<string, LabMetaValue>;

export interface LabRun {
  id: string;
  scenario: string;
  status: string;
  targetUserId: string | null;
  outcome: LabMetaRecord | null;
  defenseSummary: LabMetaRecord | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface LabRunEvent {
  id: string;
  labRunId: string;
  kind: string;
  actorUserId: string | null;
  message: string;
  meta: LabMetaRecord;
  createdAt: string;
}

export interface LabDefense {
  scenario: string;
  defenseEnabled: boolean;
  challengeThreshold: number | null;
  holdThreshold: number | null;
}

export type LabDecision = "allowed" | "challenged" | "held" | "blocked";

export function decisionOf(event: LabRunEvent): LabDecision | null {
  const value = event.meta["decision"];
  if (value === "allowed" || value === "challenged" || value === "held" || value === "blocked") {
    return value;
  }
  return null;
}

export function isStepEvent(event: LabRunEvent): boolean {
  return event.kind === "step";
}

export function riskFeedEvents(events: readonly LabRunEvent[]): LabRunEvent[] {
  return events.filter(
    (event) => typeof event.meta["ruleCode"] === "string" && event.meta["ruleCode"] !== null,
  );
}

export function outcomeNumber(run: LabRun | null, key: string): number {
  const value = run?.outcome?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function outcomeString(run: LabRun | null, key: string): string | null {
  const value = run?.outcome?.[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

export type LabVerdict = "stopped" | "succeeded" | "baseline_passed";

export function verdictOf(run: LabRun | null): LabVerdict | null {
  const value = outcomeString(run, "verdict");
  if (value === "stopped" || value === "succeeded" || value === "baseline_passed") {
    return value;
  }
  return null;
}

export function formatLabMoney(amountMinor: number, currency: string, locale: string): string {
  const exponent = exponentForCurrency(currency);
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(
    amountMinor / 10 ** exponent,
  );
}

export function formatLabDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

/** i18n key suffix for a scenario code (`lab.scenarios.<suffix>.*`). */
export function scenarioI18nKey(code: string): string {
  return code;
}
