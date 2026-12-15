import { describe, expect, it } from "bun:test";
import {
  LAB_DEFENSE_LAYERS,
  defenseLayerForErrorCode,
  defenseLayerForQrCode,
  defenseLayerForRuleCode,
  defenseLayerGroup,
  defenseLayersForQrCodes,
  defenseLayersForRuleCodes,
  isLabDefenseLayerId,
} from "../src/lab/layers";
import { computeLabVerdict, scenarioByCode } from "../src/lab/pure";
import type { QrRejectCode } from "../src/risk/qr/qr-integrity";

describe("lab defense-layer attribution", () => {
  it("catalog is unique and every layer has a group", () => {
    expect(new Set(LAB_DEFENSE_LAYERS).size).toBe(LAB_DEFENSE_LAYERS.length);
    for (const layer of LAB_DEFENSE_LAYERS) {
      expect(isLabDefenseLayerId(layer)).toBe(true);
      expect(["qr", "risk", "detector", "workflow"]).toContain(defenseLayerGroup(layer));
    }
  });

  it("maps every seeded risk rule to its layer", () => {
    const expected = {
      blacklist_global: "risk_blacklist",
      login_anomaly_lockout: "risk_login",
      structuring_hold: "risk_structuring",
      velocity_hold: "risk_velocity",
      new_recipient_hold: "risk_recipient",
      refund_velocity_hold: "risk_refund",
      device_mismatch_challenge: "risk_device",
      amount_threshold_challenge: "risk_amount",
    } as const;
    for (const [code, layer] of Object.entries(expected)) {
      expect(defenseLayerForRuleCode(code)).toBe(layer as never);
    }
  });

  it("maps every QR reject code to its exact QR layer", () => {
    const expected: Record<QrRejectCode, string> = {
      crc_invalid: "qr_integrity",
      non_payment_payload: "qr_payload_shape",
      collect_disguised_as_payment: "qr_payload_shape",
      unknown_merchant: "qr_merchant_registry",
      suspended_merchant: "qr_merchant_registry",
      merchant_mismatch: "qr_merchant_registry",
      amount_mismatch: "qr_amount_binding",
      amount_missing: "qr_amount_binding",
      unsupported_currency: "qr_payload_shape",
      url_scheme: "qr_payload_shape",
      gallery_scan: "qr_source_warning",
      merchant_name_mismatch: "qr_name_comparison",
      new_merchant: "qr_merchant_reputation",
      reported_activity: "qr_merchant_reputation",
    };
    for (const [code, layer] of Object.entries(expected)) {
      expect(defenseLayerForQrCode(code as QrRejectCode)).toBe(layer as never);
    }
    expect(defenseLayersForQrCodes(["crc_invalid", "unknown_merchant", "crc_invalid"])).toEqual([
      "qr_integrity",
      "qr_merchant_registry",
    ]);
  });

  it("maps payment guard error codes and leaves risk errors to rule codes", () => {
    expect(defenseLayerForErrorCode("TRANSFER_DAILY_LIMIT_EXCEEDED")).toBe("payment_limits");
    expect(defenseLayerForErrorCode("TRANSFER_FORBIDDEN")).toBe("auth_guard");
    expect(defenseLayerForErrorCode("WALLET_IDEMPOTENCY_CONFLICT")).toBe("idempotency");
    expect(defenseLayerForErrorCode("TRANSFER_RISK_BLOCKED")).toBeNull();
    expect(defenseLayerForErrorCode(null)).toBeNull();
  });

  it("falls back for open rule-code sets without losing the code family", () => {
    expect(defenseLayerForRuleCode("custom_rule_from_db")).toBe("risk_rules");
    expect(defenseLayerForRuleCode("RC_SOMETHING_NEW")).toBe("fraud_policy");
    expect(defenseLayerForRuleCode("RC_QR_SOMETHING_NEW")).toBe("qr_integrity");
    expect(defenseLayerForRuleCode(null)).toBeNull();
    expect(defenseLayersForRuleCodes(["velocity_hold", "RC_MODEL_HIGH_SCORE"])).toEqual([
      "risk_velocity",
      "fraud_model",
    ]);
  });

  it("verdict aggregates every layer that stopped a step, once", () => {
    const result = computeLabVerdict(scenarioByCode("account_takeover")!, [
      {
        index: 1,
        kind: "risk_eval",
        decision: "challenged",
        amountMinor: 200_000,
        ruleCode: "device_mismatch_challenge",
        score: 70,
        defenseLayer: "risk_device",
        defenseLayers: ["risk_device"],
      },
      {
        index: 2,
        kind: "transfer",
        decision: "held",
        amountMinor: 200_000,
        ruleCode: "new_recipient_hold",
        score: null,
        defenseLayer: "risk_recipient",
        defenseLayers: ["risk_recipient", "risk_amount"],
      },
      {
        index: 3,
        kind: "transfer",
        decision: "blocked",
        amountMinor: 200_000,
        ruleCode: "amount_threshold_challenge",
        score: null,
        defenseLayer: "risk_device",
        defenseLayers: ["risk_device"],
      },
      {
        index: 4,
        kind: "transfer",
        decision: "allowed",
        amountMinor: 100,
        ruleCode: null,
        score: null,
        defenseLayers: ["risk_velocity"],
      },
    ]);
    expect(result.verdict).toBe("stopped");
    expect(result.stoppedBy).toBe("device_mismatch_challenge");
    expect(result.stoppedByLayer).toBe("risk_device");
    expect(result.layersFired).toEqual(["risk_device", "risk_recipient", "risk_amount"]);
  });

  it("verdict derives the primary layer from the singular field and handles empty runs", () => {
    const single = computeLabVerdict(scenarioByCode("velocity_fraud")!, [
      {
        index: 1,
        kind: "transfer",
        decision: "held",
        amountMinor: 5000,
        ruleCode: "velocity_hold",
        score: null,
        defenseLayer: "risk_velocity",
      },
    ]);
    expect(single.layersFired).toEqual(["risk_velocity"]);
    expect(single.stoppedByLayer).toBe("risk_velocity");

    const empty = computeLabVerdict(scenarioByCode("baseline")!, []);
    expect(empty.verdict).toBe("baseline_passed");
    expect(empty.layersFired).toEqual([]);
    expect(empty.stoppedByLayer).toBeNull();
  });
});
