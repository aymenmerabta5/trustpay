// Ranked, analyst-facing reasons for one fraud decision.
//
// Two independent evidence streams are merged into one top-3 list:
//   1. exact model contributions per feature (see contributions.ts), and
//   2. the policy's transparent-rule / signal reason codes.
//
// The streams do not share a natural unit: model contributions are CatBoost
// margin (logit) deltas, while a rule has no numeric weight. A rule that raised
// the decision is therefore credited with the margin lift it supplied
// (`margin(ruleDecision) - margin(score)`), so a blacklist block on a calm
// model outranks ordinary feature movement; a rule that did not change the
// decision gets zero and only fills the list when fewer than three model
// features are positive. This is a ranking heuristic, documented and
// deterministic - not part of the model.
//
// Pure module: no DB, network or server-only imports.

import { FRAUD_MODEL_BUNDLE } from "../fraud/model";
import {
  FRAUD_DECISION_SEVERITY,
  maxDecision,
  type FraudDecisionValue,
  type FraudReasonCode,
} from "../fraud/policy";
import { explainModelMargin } from "./contributions";

export type FraudTopReasonSource = "model" | "rule" | "signal";

export interface FraudTopReason {
  rank: number;
  code: string;
  label: string;
  detail: string;
  source: FraudTopReasonSource;
  /** Margin-scale weight used for ranking (0 for descriptive signals). */
  contribution: number;
}

export interface FraudReasonInput {
  features: Record<string, number | string>;
  reasonCodes: readonly FraudReasonCode[];
  score: number;
  thresholds: { review: number; block: number };
  modelDecision: FraudDecisionValue;
  ruleDecision: FraudDecisionValue;
}

export interface FraudReasonRanking {
  topReasons: FraudTopReason[];
  modelContributions: { feature: string; contribution: number; value: number | string }[];
  margin: number;
  expectedMargin: number;
  additivityResidual: number;
}

export interface PersistedTopReason {
  code: string;
  label: string;
  source: string;
  contribution: number;
}

const FEATURE_LABELS: Readonly<Record<string, string>> = Object.freeze({
  amount_dzd: "Payment amount",
  amount_log: "Payment amount (log)",
  amount_channel_z: "Unusual amount for channel",
  is_round_100: "Round amount (100)",
  is_round_1000: "Round amount (1,000)",
  small_amount: "Small payment",
  ip_mismatch: "IP location mismatch",
  geo_mismatch: "Merchant location mismatch",
  device_age_days: "Device age",
  device_is_new: "New device",
  failed_pins_1h: "Failed PIN attempts",
  pins_gt0: "Failed PIN attempts",
  payer_txn_count_1h: "Payer velocity (1h)",
  payer_amount_sum_1h: "Payer amount velocity (1h)",
  device_txn_count_1h: "Device velocity (1h)",
  merchant_txn_count_1h: "Merchant velocity (1h)",
  velocity_max: "Peak velocity",
  payer_amt_ratio: "Payer amount ratio",
  channel: "Payment channel",
  merchant_sector_naa: "Merchant sector",
  merchant_wilaya: "Merchant wilaya",
  scf_revenue_account: "Revenue account",
  payer_home_wilaya: "Payer home wilaya",
  ip_wilaya: "IP wilaya",
  device_os: "Device OS",
  hour_of_day: "Hour of day",
  is_night: "Night payment",
  night_new_device: "Night payment on a new device",
  dow: "Day of week",
  day_of_month: "Day of month",
  month_idx: "Month",
  is_weekend: "Weekend",
  hour_sin: "Hour (cyclic sin)",
  hour_cos: "Hour (cyclic cos)",
});

const SOURCE_RANK: Readonly<Record<FraudTopReasonSource, number>> = {
  rule: 2,
  model: 1,
  signal: 0,
};

const MIN_ABS_CONTRIBUTION = 1e-9;
const TOP_REASON_LIMIT = 3;

function logit(probability: number): number {
  const clamped = Math.min(Math.max(probability, 1e-9), 1 - 1e-9);
  return Math.log(clamped / (1 - clamped));
}

function signed(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(3)}`;
}

function formatValue(value: number | string): string {
  if (typeof value === "string") return value;
  return Number.isInteger(value) ? String(value) : value.toFixed(4);
}

function featureLabel(feature: string): string {
  return FEATURE_LABELS[feature] ?? feature.replaceAll("_", " ");
}

function asTopReasonSource(source: string): FraudTopReasonSource {
  return source === "rule" || source === "signal" || source === "model" ? source : "signal";
}

/**
 * Margin lift a rule supplied: zero when the rules did not raise the decision,
 * otherwise the distance from the model margin to the threshold the rule
 * forced the payment into.
 */
function ruleLift(input: FraudReasonInput): number {
  if (FRAUD_DECISION_SEVERITY[input.ruleDecision] <= FRAUD_DECISION_SEVERITY[input.modelDecision]) {
    return 0;
  }
  const target = input.ruleDecision === "block" ? input.thresholds.block : input.thresholds.review;
  return Math.max(0, logit(target) - logit(input.score));
}

/**
 * Merge model contributions and policy reasons into a ranked top-3.
 *
 * For non-approve decisions entries are ranked by contribution (positive
 * first); for an approve decision they are ranked by absolute contribution, so
 * the protective features that kept the score low are the explanation. Ties
 * prefer rules over model features over signals, then the original order.
 */
export function rankFraudReasons(input: FraudReasonInput): FraudReasonRanking {
  const layout = FRAUD_MODEL_BUNDLE.pipeline;
  const floats = layout.floatFeatureNames.map((name) => Number(input.features[name] ?? 0));
  const cats = layout.catFeatureNames.map((name) => String(input.features[name] ?? ""));
  const explanation = explainModelMargin(FRAUD_MODEL_BUNDLE.model, floats, cats, {
    floatFeatureNames: layout.floatFeatureNames,
    catFeatureNames: layout.catFeatureNames,
  });

  const lift = ruleLift(input);
  const rulesChangedDecision =
    FRAUD_DECISION_SEVERITY[input.ruleDecision] > FRAUD_DECISION_SEVERITY[input.modelDecision];
  interface Entry extends FraudTopReason {
    order: number;
    decisionChanging: boolean;
  }
  const entries: Entry[] = [];
  let order = 0;

  for (const reason of input.reasonCodes) {
    const source = asTopReasonSource(reason.source);
    entries.push({
      rank: 0,
      code: reason.code,
      label: reason.label,
      detail: reason.detail,
      source,
      contribution: source === "rule" ? lift : 0,
      order: order++,
      decisionChanging: source === "rule" && rulesChangedDecision,
    });
  }

  const modelContributions = explanation.contributions
    .map((entry) => ({
      ...entry,
      value: input.features[entry.feature] ?? 0,
    }))
    .filter((entry) => Math.abs(entry.contribution) > MIN_ABS_CONTRIBUTION);

  for (const entry of modelContributions) {
    entries.push({
      rank: 0,
      code: entry.feature,
      label: featureLabel(entry.feature),
      detail: `${entry.feature} = ${formatValue(entry.value)}; margin contribution ${signed(entry.contribution)}.`,
      source: "model",
      contribution: entry.contribution,
      order: order++,
      decisionChanging: false,
    });
  }

  // Merge duplicate codes defensively (a rule and a feature can share a code
  // once mappings evolve): sum the contributions, keep the stronger source.
  const byCode = new Map<string, Entry>();
  for (const entry of entries) {
    const existing = byCode.get(entry.code);
    if (!existing) {
      byCode.set(entry.code, entry);
      continue;
    }
    byCode.set(entry.code, {
      ...(SOURCE_RANK[entry.source] > SOURCE_RANK[existing.source] ? entry : existing),
      contribution: existing.contribution + entry.contribution,
      order: Math.min(existing.order, entry.order),
      decisionChanging: existing.decisionChanging || entry.decisionChanging,
    });
  }

  // Approved payments are explained by what kept them low (protective
  // features), so rank those by magnitude; flagged payments rank risk-raising
  // evidence first.
  const rankByMagnitude = maxDecision(input.modelDecision, input.ruleDecision) === "approve";
  const weightOf = (entry: Entry): number =>
    rankByMagnitude ? Math.abs(entry.contribution) : entry.contribution;
  const ranked = [...byCode.values()].sort((a, b) => {
    // A rule that forced the decision is a sufficient explanation: it ranks
    // above model evidence even when one feature moved the margin more.
    if (a.decisionChanging !== b.decisionChanging) return a.decisionChanging ? -1 : 1;
    const aWeight = weightOf(a);
    const bWeight = weightOf(b);
    if (bWeight !== aWeight) return bWeight - aWeight;
    if (SOURCE_RANK[b.source] !== SOURCE_RANK[a.source]) {
      return SOURCE_RANK[b.source] - SOURCE_RANK[a.source];
    }
    return a.order - b.order;
  });

  const topReasons = ranked.slice(0, TOP_REASON_LIMIT).map((entry, index) => ({
    rank: index + 1,
    code: entry.code,
    label: entry.label,
    detail: entry.detail,
    source: entry.source,
    contribution: entry.contribution,
  }));

  return {
    topReasons,
    modelContributions,
    margin: explanation.margin,
    expectedMargin: explanation.expectedMargin,
    additivityResidual: explanation.additivityResidual,
  };
}

/** Compact shape persisted in `fraud_case_items.top_reasons` / `fraud_cases.top_reasons`. */
export function toPersistedTopReasons(reasons: readonly FraudTopReason[]): PersistedTopReason[] {
  return reasons.map((reason) => ({
    code: reason.code,
    label: reason.label,
    source: reason.source,
    contribution: reason.contribution,
  }));
}
