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

export type DefenseLayerGroup = "qr" | "risk" | "detector" | "workflow" | "other";

export interface DefenseLayerDef {
  id: string;
  group: DefenseLayerGroup;
}

export const DEFENSE_LAYER_GROUPS: readonly DefenseLayerGroup[] = [
  "qr",
  "risk",
  "detector",
  "workflow",
  "other",
] as const;

/**
 * Display catalog mirrored from the services layer taxonomy
 * (packages/services/src/lab/layers.ts). The backend is authoritative for
 * attribution; this list only drives labels and the coverage panel.
 */
export const DEFENSE_LAYERS: readonly DefenseLayerDef[] = [
  { id: "qr_integrity", group: "qr" },
  { id: "qr_payload_shape", group: "qr" },
  { id: "qr_merchant_registry", group: "qr" },
  { id: "qr_amount_binding", group: "qr" },
  { id: "qr_name_comparison", group: "qr" },
  { id: "qr_source_warning", group: "qr" },
  { id: "qr_merchant_reputation", group: "qr" },
  { id: "risk_blacklist", group: "risk" },
  { id: "risk_velocity", group: "risk" },
  { id: "risk_structuring", group: "risk" },
  { id: "risk_amount", group: "risk" },
  { id: "risk_recipient", group: "risk" },
  { id: "risk_refund", group: "risk" },
  { id: "risk_device", group: "risk" },
  { id: "risk_login", group: "risk" },
  { id: "risk_network", group: "risk" },
  { id: "risk_rules", group: "risk" },
  { id: "fraud_model", group: "detector" },
  { id: "fraud_policy", group: "detector" },
  { id: "fraud_cost_policy", group: "detector" },
  { id: "merchant_reputation", group: "detector" },
  { id: "trust_signals", group: "detector" },
  { id: "dispute_evidence", group: "workflow" },
  { id: "payment_limits", group: "workflow" },
  { id: "auth_guard", group: "workflow" },
  { id: "idempotency", group: "workflow" },
];

const GROUP_BY_LAYER = new Map(DEFENSE_LAYERS.map((layer) => [layer.id, layer.group]));

export function isKnownDefenseLayer(id: string): boolean {
  return GROUP_BY_LAYER.has(id);
}

function splitMetaList(value: LabMetaValue | undefined): string[] {
  if (typeof value !== "string" || value.length === 0) return [];
  return value.split(",").filter((item) => item.length > 0);
}

/**
 * Layer ids recorded on one step event. New runs write `meta.defenseLayers`
 * (comma-joined); the singular `meta.defenseLayer` is the fallback for the
 * primary attribution.
 */
export function eventLayerIds(event: LabRunEvent): string[] {
  const layers = splitMetaList(event.meta["defenseLayers"]);
  if (layers.length > 0) return layers;
  const primary = event.meta["defenseLayer"];
  return typeof primary === "string" && primary.length > 0 ? [primary] : [];
}

/** Exact codes behind the attribution of one step (`meta.defenseCodes`). */
export function eventDefenseCodes(event: LabRunEvent): string[] {
  return splitMetaList(event.meta["defenseCodes"]);
}

/**
 * Advisory layers for one step (`meta.defenseWarnings`). Before the split,
 * allowed steps carried their warning layers in `defenseLayers`, so that is
 * kept as a backward-compatible fallback.
 */
export function eventWarningLayerIds(event: LabRunEvent): string[] {
  const warnings = splitMetaList(event.meta["defenseWarnings"]);
  if (warnings.length > 0) return warnings;
  return decisionOf(event) === "allowed" ? eventLayerIds(event) : [];
}

/** Layers recorded on a run verdict (`outcome.layersFired`). */
export function runLayerIds(run: LabRun | null): string[] {
  return splitMetaList(run?.outcome?.["layersFired"]);
}

export function runStoppedByLayer(run: LabRun | null): string | null {
  return outcomeString(run, "stoppedByLayer");
}

export interface DefenseLayerCoverage {
  id: string;
  group: DefenseLayerGroup;
  /** Steps this layer stopped (non-allowed decision). */
  steps: number;
  /** Steps this layer only warned on (allowed decision). */
  warnings: number;
}

export interface DefenseLayerCoverageReport {
  /** False for runs recorded before layer attribution existed. */
  recorded: boolean;
  /** Non-allowed steps with no attributed layer (unknown rule/error). */
  unattributed: number;
  layers: DefenseLayerCoverage[];
}

/**
 * Coverage of every known layer for the events of one run, plus any layer id
 * the backend reported that this client does not know yet (future-proof).
 * Layers that never engaged are kept with zero counts so the panel shows the
 * full defense surface, not only the successful catches. A layer on an
 * allowed step is a warning, never a catch.
 */
export function layerCoverage(events: readonly LabRunEvent[]): DefenseLayerCoverageReport {
  const stepCounts = new Map<string, number>();
  const warningCounts = new Map<string, number>();
  let recorded = false;
  let unattributed = 0;
  for (const event of events) {
    if (!isStepEvent(event)) continue;
    if ("defenseLayers" in event.meta || "defenseLayer" in event.meta) recorded = true;
    const decision = decisionOf(event);
    const nonAllowed = decision !== null && decision !== "allowed";
    const catchLayers = eventLayerIds(event);
    const warningLayers = new Set(eventWarningLayerIds(event));
    if (!nonAllowed) {
      for (const layer of catchLayers) warningLayers.add(layer);
    } else {
      if (catchLayers.length === 0) unattributed += 1;
      for (const layer of catchLayers) {
        stepCounts.set(layer, (stepCounts.get(layer) ?? 0) + 1);
      }
    }
    for (const layer of warningLayers) {
      warningCounts.set(layer, (warningCounts.get(layer) ?? 0) + 1);
    }
  }
  const layers: DefenseLayerCoverage[] = DEFENSE_LAYERS.map((layer) => ({
    id: layer.id,
    group: layer.group,
    steps: stepCounts.get(layer.id) ?? 0,
    warnings: warningCounts.get(layer.id) ?? 0,
  }));
  for (const id of new Set([...stepCounts.keys(), ...warningCounts.keys()])) {
    if (!isKnownDefenseLayer(id)) {
      layers.push({
        id,
        group: "other",
        steps: stepCounts.get(id) ?? 0,
        warnings: warningCounts.get(id) ?? 0,
      });
    }
  }
  return { recorded, unattributed, layers };
}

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
