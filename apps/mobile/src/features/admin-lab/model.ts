import { formatAmountMinor } from "@repo/kernel";
import type { AdminNativeKey } from "@/features/admin-users/messages";
import type { LabDecision, LabRun, LabRunEvent, LabScenarioCode, LabVerdict } from "./types";

/** Pure view model for the attack lab. No React, routing or network access. */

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
];

function isScenarioCode(code: string): code is LabScenarioCode {
  return (LAB_SCENARIO_CODES as readonly string[]).includes(code);
}

export function scenarioTitleKey(code: string): AdminNativeKey {
  return isScenarioCode(code)
    ? (`lab.scenarios.${code}.title` as AdminNativeKey)
    : "lab.scenarios.baseline.title";
}

export function scenarioDescriptionKey(code: string): AdminNativeKey {
  return isScenarioCode(code)
    ? (`lab.scenarios.${code}.description` as AdminNativeKey)
    : "lab.scenarios.baseline.description";
}

export function decisionOf(event: LabRunEvent): LabDecision | null {
  const value = event.meta["decision"];
  if (value === "allowed" || value === "challenged" || value === "held" || value === "blocked") {
    return value;
  }
  return null;
}

export function decisionKey(decision: LabDecision): AdminNativeKey {
  switch (decision) {
    case "challenged":
      return "lab.decisions.challenged";
    case "held":
      return "lab.decisions.held";
    case "blocked":
      return "lab.decisions.blocked";
    default:
      return "lab.decisions.allowed";
  }
}

export function isStepEvent(event: LabRunEvent): boolean {
  return event.kind === "step";
}

export function riskFeedEvents(events: readonly LabRunEvent[]): LabRunEvent[] {
  return events.filter((event) => typeof event.meta["ruleCode"] === "string");
}

export function outcomeNumber(run: LabRun | null, key: string): number {
  const value = run?.outcome?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function outcomeString(run: LabRun | null, key: string): string | null {
  const value = run?.outcome?.[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function verdictOf(run: LabRun | null): LabVerdict | null {
  const value = outcomeString(run, "verdict");
  if (value === "stopped" || value === "succeeded" || value === "baseline_passed") return value;
  return null;
}

export function verdictKey(verdict: LabVerdict | null): AdminNativeKey | null {
  if (verdict === "stopped") return "lab.verdictStopped";
  if (verdict === "succeeded") return "lab.verdictSucceeded";
  if (verdict === "baseline_passed") return "lab.verdictBaseline";
  return null;
}

export function formatLabMoney(amountMinor: number, currency: string, locale: string): string {
  return formatAmountMinor(amountMinor, currency, locale);
}

export function formatLabDate(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

const LAB_ERROR_KEYS: Readonly<Record<string, AdminNativeKey>> = {
  LAB_UNAUTHENTICATED: "lab.errors.unauthorized",
  LAB_FORBIDDEN: "lab.errors.forbidden",
  LAB_INVALID_INPUT: "lab.errors.invalid",
  LAB_SCENARIO_NOT_FOUND: "lab.errors.notFound",
  LAB_RUN_NOT_FOUND: "lab.errors.notFound",
  LAB_NOT_LAB_USER: "lab.errors.labUser",
  LAB_WALLET_NOT_FOUND: "lab.errors.notFound",
};

export function labErrorKey(code: string | null): AdminNativeKey {
  return (code && LAB_ERROR_KEYS[code]) || "lab.errors.generic";
}

/** Machine error code from an oRPC failure. */
export function labErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const data = (error as { data?: unknown }).data;
  if (typeof data !== "object" || data === null) return null;
  const code = (data as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}
