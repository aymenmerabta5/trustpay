// Pure defense-layer taxonomy for the attack lab.
//
// A "layer" is the family of control that can stop an attack step. The exact
// mechanism (risk rule code, QR reject code, detector reason code) is kept
// alongside the layer so the admin simulation page can attribute every
// decision: which layer caught the step, with which code.
//
// Pure module: no `server-only`, DB or network imports.

import type { QrRejectCode } from "../risk/qr/qr-integrity";

export const LAB_DEFENSE_LAYER_GROUPS = ["qr", "risk", "detector", "workflow"] as const;
export type LabDefenseLayerGroup = (typeof LAB_DEFENSE_LAYER_GROUPS)[number];

/**
 * Every layer the lab can attribute a decision to. Order is display order
 * (QR first: the QR validator is the innermost defense of a QR payment).
 */
export const LAB_DEFENSE_LAYERS = [
  // QR validator controls (QrDefense in risk/qr/qr-integrity.ts).
  "qr_integrity",
  "qr_payload_shape",
  "qr_merchant_registry",
  "qr_amount_binding",
  "qr_name_comparison",
  "qr_source_warning",
  "qr_merchant_reputation",
  // Risk rules engine (risk_rules rows + fraud policy rules/signals).
  "risk_blacklist",
  "risk_velocity",
  "risk_structuring",
  "risk_amount",
  "risk_recipient",
  "risk_refund",
  "risk_device",
  "risk_login",
  "risk_network",
  "risk_rules",
  // Fraud detector (model, transparent policy, cost policy, trust).
  "fraud_model",
  "fraud_policy",
  "fraud_cost_policy",
  "merchant_reputation",
  "trust_signals",
  // Payment workflow and platform guards.
  "dispute_evidence",
  "payment_limits",
  "auth_guard",
  "idempotency",
] as const;

export type LabDefenseLayerId = (typeof LAB_DEFENSE_LAYERS)[number];

const GROUP_BY_LAYER: Record<LabDefenseLayerId, LabDefenseLayerGroup> = {
  qr_integrity: "qr",
  qr_payload_shape: "qr",
  qr_merchant_registry: "qr",
  qr_amount_binding: "qr",
  qr_name_comparison: "qr",
  qr_source_warning: "qr",
  qr_merchant_reputation: "qr",
  risk_blacklist: "risk",
  risk_velocity: "risk",
  risk_structuring: "risk",
  risk_amount: "risk",
  risk_recipient: "risk",
  risk_refund: "risk",
  risk_device: "risk",
  risk_login: "risk",
  risk_network: "risk",
  risk_rules: "risk",
  fraud_model: "detector",
  fraud_policy: "detector",
  fraud_cost_policy: "detector",
  merchant_reputation: "detector",
  trust_signals: "detector",
  dispute_evidence: "workflow",
  payment_limits: "workflow",
  auth_guard: "workflow",
  idempotency: "workflow",
};

export function isLabDefenseLayerId(value: string): value is LabDefenseLayerId {
  return (LAB_DEFENSE_LAYERS as readonly string[]).includes(value);
}

export function defenseLayerGroup(id: LabDefenseLayerId): LabDefenseLayerGroup {
  return GROUP_BY_LAYER[id];
}

/**
 * Exact risk-rule / reason-code to layer table. Rule codes are the seeded
 * `risk_rules.code` values (packages/database/src/seed/risk.ts) and the
 * `RC_*` reason codes produced by the fraud policy and QR pre-scoring.
 */
const RULE_CODE_LAYERS: Readonly<Record<string, LabDefenseLayerId>> = {
  // Seeded default risk rules.
  blacklist_global: "risk_blacklist",
  login_anomaly_lockout: "risk_login",
  structuring_hold: "risk_structuring",
  velocity_hold: "risk_velocity",
  new_recipient_hold: "risk_recipient",
  refund_velocity_hold: "risk_refund",
  device_mismatch_challenge: "risk_device",
  amount_threshold_challenge: "risk_amount",

  // Fraud policy rules (risk/fraud/policy.ts).
  RC_BLACKLIST_MATCH: "risk_blacklist",
  RC_SIM_SWAP_PATTERN: "risk_device",
  RC_BURST_NEW_DEVICE: "risk_velocity",
  RC_VELOCITY_1H: "risk_velocity",
  RC_SHARED_ENTITY_NETWORK: "risk_network",
  RC_BURST_1M: "risk_velocity",
  RC_FREQUENCY_SPIKE: "risk_velocity",
  RC_VELOCITY_MULTI_WINDOW: "risk_velocity",
  RC_AMOUNT_VELOCITY: "risk_amount",
  RC_BURST_SHAPE: "risk_velocity",
  RC_SHARED_BENEFICIARY: "risk_network",
  RC_MERCHANT_REPUTATION: "merchant_reputation",
  RC_BENEFICIARY_FRAUD_HISTORY: "risk_recipient",
  RC_SIM_CHANGED_NEW_DEVICE: "risk_device",
  RC_DEVICE_INTEGRITY: "risk_device",

  // Detector signals (risk/fraud/policy.ts).
  RC_NEW_DEVICE: "risk_device",
  RC_AMOUNT_ANOMALY: "risk_amount",
  RC_FAILED_PINS: "risk_login",
  RC_IP_MISMATCH: "risk_network",
  RC_GEO_MISMATCH: "risk_network",
  RC_PHISHING_CHANNEL: "risk_recipient",
  RC_MERCHANT_RISK: "merchant_reputation",
  RC_MULE_CASH_IN: "risk_network",
  RC_NEW_BENEFICIARY: "risk_recipient",
  RC_YOUNG_BENEFICIARY: "risk_recipient",
  RC_SIM_CHANGED: "risk_device",
  RC_DEVICE_UNBOUND: "risk_device",

  // Model / decision / cost policy.
  RC_MODEL_HIGH_SCORE: "fraud_model",
  RC_STEP_UP_CHALLENGE: "fraud_policy",
  RC_SETTLEMENT_HOLD: "fraud_policy",
  RC_EXPECTED_LOSS_BLOCK: "fraud_cost_policy",
  RC_TRUSTED_BENEFICIARY: "trust_signals",
  RC_TRUSTED_MERCHANT: "trust_signals",

  // QR validator reason codes (risk/qr/qr-integrity.ts).
  RC_QR_TAMPERED: "qr_integrity",
  RC_QR_UNSUPPORTED_CURRENCY: "qr_payload_shape",
  RC_QR_URL_SCHEME: "qr_payload_shape",
  RC_QR_COLLECT_REQUEST: "qr_payload_shape",
  RC_QR_NON_PAYMENT: "qr_payload_shape",
  RC_QR_UNKNOWN_MERCHANT: "qr_merchant_registry",
  RC_QR_SUSPENDED_MERCHANT: "qr_merchant_registry",
  RC_QR_MERCHANT_MISMATCH: "qr_merchant_registry",
  RC_QR_NEW_MERCHANT: "qr_merchant_reputation",
  RC_QR_REPORTED_ACTIVITY: "qr_merchant_reputation",
  RC_QR_AMOUNT_MISSING: "qr_amount_binding",
  RC_QR_AMOUNT_MISMATCH: "qr_amount_binding",
  RC_QR_MERCHANT_NAME_MISMATCH: "qr_name_comparison",
  RC_QR_STATIC_CODE: "qr_source_warning",
  RC_QR_GALLERY_SCAN: "qr_source_warning",

  // Lab-only workflow codes.
  dispute_evidence_seller_wins: "dispute_evidence",
};

/**
 * Layer for one rule/reason code. Unknown `RC_QR_*` codes stay in the QR
 * integrity family, any other `RC_*` code is detector policy, and any other
 * code is a risk rule (rule codes are database-owned, so the set is open).
 */
export function defenseLayerForRuleCode(code: string | null | undefined): LabDefenseLayerId | null {
  if (!code) return null;
  const exact = RULE_CODE_LAYERS[code];
  if (exact) return exact;
  if (code.startsWith("RC_QR_")) return "qr_integrity";
  if (code.startsWith("RC_")) return "fraud_policy";
  return "risk_rules";
}

/** Layer for one QR validator reject/warning code. */
const QR_CODE_LAYERS: Readonly<Record<QrRejectCode, LabDefenseLayerId>> = {
  crc_invalid: "qr_integrity",
  non_payment_payload: "qr_payload_shape",
  collect_disguised_as_payment: "qr_payload_shape",
  url_scheme: "qr_payload_shape",
  unsupported_currency: "qr_payload_shape",
  unknown_merchant: "qr_merchant_registry",
  suspended_merchant: "qr_merchant_registry",
  merchant_mismatch: "qr_merchant_registry",
  amount_mismatch: "qr_amount_binding",
  amount_missing: "qr_amount_binding",
  gallery_scan: "qr_source_warning",
  merchant_name_mismatch: "qr_name_comparison",
  new_merchant: "qr_merchant_reputation",
  reported_activity: "qr_merchant_reputation",
};

export function defenseLayerForQrCode(code: QrRejectCode): LabDefenseLayerId {
  return QR_CODE_LAYERS[code];
}

/** Distinct layers for a set of QR codes, in first-seen order. */
export function defenseLayersForQrCodes(codes: readonly QrRejectCode[]): LabDefenseLayerId[] {
  const layers: LabDefenseLayerId[] = [];
  for (const code of codes) {
    const layer = QR_CODE_LAYERS[code];
    if (!layers.includes(layer)) layers.push(layer);
  }
  return layers;
}

/** Distinct layers for a set of rule/reason codes, in first-seen order. */
export function defenseLayersForRuleCodes(
  codes: readonly (string | null | undefined)[],
): LabDefenseLayerId[] {
  const layers: LabDefenseLayerId[] = [];
  for (const code of codes) {
    const layer = defenseLayerForRuleCode(code);
    if (layer && !layers.includes(layer)) layers.push(layer);
  }
  return layers;
}

/**
 * Service error codes that are themselves a defense (limits, frozen account,
 * replay). Risk errors are attributed through their rule code instead.
 */
const ERROR_CODE_LAYERS: Readonly<Record<string, LabDefenseLayerId>> = {
  TRANSFER_DAILY_LIMIT_EXCEEDED: "payment_limits",
  TRANSFER_FORBIDDEN: "auth_guard",
  TRANSFER_RECIPIENT_BLOCKED: "risk_recipient",
  TRANSFER_REQUEST_EXPIRED: "payment_limits",
  TRANSFER_REQUEST_ALREADY_PAID: "idempotency",
  TRANSFER_REQUEST_NOT_PAYABLE: "payment_limits",
  WALLET_IDEMPOTENCY_CONFLICT: "idempotency",
};

export function defenseLayerForErrorCode(
  code: string | null | undefined,
): LabDefenseLayerId | null {
  if (!code) return null;
  return ERROR_CODE_LAYERS[code] ?? null;
}
