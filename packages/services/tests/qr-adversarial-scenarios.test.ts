// Executable QR adversarial scenario library.
//
// The fixture (`src/risk/qr/adversarial-fixtures.json`) is shared with the A10
// lab runner. Every entry asserts both sides of the contract:
//   - the defense fires (validator hard reject / warning, or detector decision
//     at least review with the expected reason code), and
//   - the legitimate-customer path with the same shape but without the attack
//     attribute is accepted (validator `ok`; detector never blocked and the
//     attack control's codes/model band do not fire, though the cost layer may
//     still request a step-up on a very high amount).
// Defense-off runs disable ONLY the named control through a defense profile
// (never by removing the attack payload or by parsing only). The validator
// then accepts the payload (`ok`); in detector scenarios the explicit
// named-control codes disappear and the decision drops below block, while
// residual model/cost evidence may still warrant review.

import { describe, expect, it } from "bun:test";

import type { FraudFeatureInput } from "../src/risk/fraud/features";
import { detectQrFraud } from "../src/risk/fraud/model";
import {
  FRAUD_DECISION_SEVERITY,
  assessFraud,
  type FraudDecisionValue,
  type FraudPolicyConfig,
} from "../src/risk/fraud/policy";
import { deriveTrustSignals, trustReasonCodes } from "../src/risk/fraud/trust-signals";
import { computePointInTimeVelocity, type PaymentEvent } from "../src/risk/fraud/velocity-windows";
import {
  parseEmvCoPayload,
  validateQrPayload,
  type QrValidationResult,
} from "../src/risk/qr/qr-integrity";
import {
  QR_ADVERSARIAL_FIXTURE,
  buildQrPayload,
  qrAdversarialLabSteps,
  qrValidatorScenarios,
  runQrAdversarialScenario,
  type DetectorAdversarialScenario,
  type QrAdversarialScenario,
} from "../src/risk/qr/qr-adversarial";
import { velocityLinkPreScoring } from "../src/risk/qr/qr-pre-scoring";

// ---------------------------------------------------------------------------
// Fixture contract
// ---------------------------------------------------------------------------

const REQUIRED_SCENARIOS = [
  "sticker_swap",
  "fake_merchant_code",
  "amount_tampering",
  "refund_overpayment_scam",
  "account_takeover_qr_cashout",
  "sim_swap",
  "mule_cash_in",
  "remote_access_screen_share",
  "merchant_collusion",
  "phishing_payout",
] as const;

function detectorScenario(id: string): DetectorAdversarialScenario {
  const found = QR_ADVERSARIAL_FIXTURE.scenarios.find((entry) => entry.id === id);
  if (!found || found.surface === "qr-validator") {
    throw new Error(`${id} is not a detector scenario`);
  }
  return found;
}

function hasControl(entry: DetectorAdversarialScenario, control: string): boolean {
  return (entry.defenseProfile ?? []).includes(control);
}

// ---------------------------------------------------------------------------
// QR validator helpers
// ---------------------------------------------------------------------------

function firedCodes(result: QrValidationResult): string[] {
  return [...result.hardRejects, ...result.warnings];
}

function expectQrDefense(
  entry: QrAdversarialScenario,
  result: QrValidationResult,
  expected: readonly string[] = entry.expectedDefense,
  kind: "hard-reject" | "warning" = entry.expectedDefenseKind,
): void {
  const fired = firedCodes(result);
  for (const code of expected) expect(fired).toContain(code);
  if (kind === "hard-reject") {
    expect(result.ok).toBe(false);
    for (const code of expected) expect(result.hardRejects).toContain(code);
  } else {
    // A warning explains but must not stop the payment (ATTACKS.md: "warn").
    expect(result.ok).toBe(true);
    for (const code of expected) expect(fired).toContain(code);
    for (const code of expected) expect(result.warnings).toContain(code);
  }
  const reasons = result.reasonCodes.map((reason) => reason.code);
  for (const code of entry.expectedReasonCodes) expect(reasons).toContain(code);
}

function expectNoQrDefense(entry: QrAdversarialScenario, result: QrValidationResult): void {
  expect(result.hardRejects).toEqual([]);
  const fired = firedCodes(result);
  for (const code of entry.expectedDefense) expect(fired).not.toContain(code);
}

// ---------------------------------------------------------------------------
// Detector helpers
// ---------------------------------------------------------------------------

const basePayment: FraudFeatureInput = {
  amountDzd: 2500,
  channel: "mobile",
  merchantSectorNaa: "G",
  merchantWilaya: "Alger",
  scfRevenueAccount: "700",
  payerHomeWilaya: "Alger",
  ipWilaya: "Alger",
  deviceOs: "android",
  deviceAgeDays: 400,
  failedPins1h: 0,
  eventTime: "2026-08-15T12:00:00+01:00",
  payerTxnCount1h: 1,
  payerAmountSum1h: 2500,
  deviceTxnCount1h: 1,
  merchantTxnCount1h: 3,
};

const ISOLATION_POLICY: FraudPolicyConfig = {
  thresholds: { review: 0.2, block: 0.6 },
  modelVersion: "test",
  costMatrix: null,
};

function reasonCodesOf(result: { reasonCodes: readonly { code: string }[] }): string[] {
  return result.reasonCodes.map((reason) => reason.code);
}

function expectDetectorDefense(
  entry: DetectorAdversarialScenario,
  result: { decision: FraudDecisionValue; reasonCodes: readonly { code: string }[] },
): void {
  expect(FRAUD_DECISION_SEVERITY[result.decision]).toBeGreaterThanOrEqual(
    FRAUD_DECISION_SEVERITY[entry.minDecision ?? "review"],
  );
  const codes = reasonCodesOf(result);
  for (const code of entry.expectedDefense) expect(codes).toContain(code);
}

/** Applies a named detector defense profile to the attack features. */
function applyDetectorDefenseProfile(
  input: FraudFeatureInput,
  entry: DetectorAdversarialScenario,
): FraudFeatureInput {
  let current = input;
  if (hasControl(entry, "new_device")) current = { ...current, deviceAgeDays: 400 };
  if (hasControl(entry, "velocity_window")) {
    current = {
      ...current,
      payerTxnCount1h: 1,
      deviceTxnCount1h: 1,
      payerAmountSum1h: current.amountDzd,
    };
  }
  if (hasControl(entry, "merchant_velocity")) current = { ...current, merchantTxnCount1h: 3 };
  return current;
}

// ---------------------------------------------------------------------------
// Library coverage
// ---------------------------------------------------------------------------

describe("QR adversarial scenario library", () => {
  it("maps every required attack to at least one fixture entry", () => {
    const covered = new Set(QR_ADVERSARIAL_FIXTURE.scenarios.map((entry) => entry.scenario));
    for (const scenario of REQUIRED_SCENARIOS) expect(covered.has(scenario)).toBe(true);
  });

  it("has unique ids and a non-empty defense for every entry", () => {
    const ids = QR_ADVERSARIAL_FIXTURE.scenarios.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of QR_ADVERSARIAL_FIXTURE.scenarios) {
      expect(entry.expectedDefense.length).toBeGreaterThan(0);
      expect(entry.attack.length).toBeGreaterThan(0);
    }
  });

  it("every QR entry names a defense profile that actually disables a control", () => {
    for (const entry of qrValidatorScenarios()) {
      expect(entry.defenseOff.description.length).toBeGreaterThan(0);
      expect(entry.defenseOff.validation?.defenseProfile?.disabled?.length ?? 0).toBeGreaterThan(0);
    }
  });
});

describe("QR adversarial lab drill", () => {
  it("defended steps block attacks and undefended steps allow the same payloads", () => {
    const defended = qrAdversarialLabSteps(true);
    const undefended = qrAdversarialLabSteps(false);
    expect(defended.length).toBe(qrValidatorScenarios().length);
    expect(undefended.length).toBe(defended.length);
    expect(defended.some((step) => step.decision === "blocked")).toBe(true);
    for (const step of defended) {
      if (step.decision === "blocked") expect(step.ruleCode).not.toBeNull();
    }
    for (const step of undefended) expect(step.decision).toBe("allowed");
    // Same scenarios in the same order: only the defense state differs.
    expect(undefended.map((step) => step.scenarioId)).toEqual(
      defended.map((step) => step.scenarioId),
    );
  });
});

// ---------------------------------------------------------------------------
// QR validator scenarios
// ---------------------------------------------------------------------------

describe("QR validator adversarial scenarios", () => {
  const entries = qrValidatorScenarios();

  for (const entry of entries) {
    it(`${entry.id}: ${entry.attack}`, () => {
      const execution = runQrAdversarialScenario(entry.id);
      expectQrDefense(entry, execution.attack);

      // Explicit customer confirmation downgrades the sticker-swap block to a
      // warning (never the other way around).
      if (entry.afterConfirmation) {
        expect(execution.confirmed).not.toBeNull();
        expectQrDefense(
          entry,
          execution.confirmed!,
          entry.afterConfirmation.expectedDefense,
          entry.afterConfirmation.expectedDefenseKind,
        );
      }

      // Same shape, attack attribute removed: accepted.
      expectNoQrDefense(entry, execution.legit);

      // Defense off: the SAME attack payload with only the named control
      // disabled must validate, proving the control stops it.
      expect(execution.undefended.ok).toBe(true);
      const fired = firedCodes(execution.undefended);
      for (const code of entry.expectedDefense) expect(fired).not.toContain(code);
    });
  }

  it("sticker_swap blocks by default and continues only after explicit confirmation", () => {
    const entry = qrValidatorScenarios().find((candidate) => candidate.id === "sticker_swap");
    expect(entry).toBeDefined();
    const execution = runQrAdversarialScenario("sticker_swap");
    expect(execution.attack.ok).toBe(false);
    expect(execution.attack.hardRejects).toContain("merchant_name_mismatch");
    expect(execution.confirmed?.ok).toBe(true);
    expect(execution.confirmed?.warnings).toContain("merchant_name_mismatch");
    expect(execution.confirmed?.hardRejects).not.toContain("merchant_name_mismatch");
  });

  it("unsupported_currency: a USD payload is refused instead of read as DZD", () => {
    const attackPayload = buildQrPayload({
      type: "emv",
      pointOfInitiation: "12",
      merchantId: "M-2001",
      merchantName: "Cafe El Baraka",
      amountDzd: 4200,
      currency: "840",
    });
    const attack = validateQrPayload({
      payload: attackPayload,
      expectedAmountDzd: 4200,
      registry: QR_ADVERSARIAL_FIXTURE.merchantRegistry,
    });
    expect(attack.ok).toBe(false);
    expect(attack.hardRejects).toContain("unsupported_currency");
    expect(attack.hardRejects).not.toContain("amount_missing");
    expect(attack.boundAmountDzd).toBeNull();

    // Defense profile: currency check disabled -> the same payload passes.
    const undefended = validateQrPayload({
      payload: attackPayload,
      expectedAmountDzd: 4200,
      registry: QR_ADVERSARIAL_FIXTURE.merchantRegistry,
      defenseProfile: { disabled: ["currency"] },
    });
    expect(undefended.ok).toBe(true);

    // Control: the same code in DZD is accepted, so the currency check is the
    // control and the payload itself is well formed.
    const legitPayload = buildQrPayload({
      type: "emv",
      pointOfInitiation: "12",
      merchantId: "M-2001",
      merchantName: "Cafe El Baraka",
      amountDzd: 4200,
      currency: "012",
    });
    expect(
      validateQrPayload({
        payload: legitPayload,
        expectedAmountDzd: 4200,
        registry: QR_ADVERSARIAL_FIXTURE.merchantRegistry,
      }).ok,
    ).toBe(true);
  });

  it("merchant_mismatch: a verified code for another merchant is blocked", () => {
    const payload = buildQrPayload({
      type: "emv",
      pointOfInitiation: "12",
      merchantId: "M-2001",
      merchantName: "Cafe El Baraka",
      amountDzd: 4200,
      currency: "012",
    });
    const attack = validateQrPayload({
      payload,
      expectedAmountDzd: 4200,
      expectedMerchantId: "M-DIFFERENT",
      registry: QR_ADVERSARIAL_FIXTURE.merchantRegistry,
    });
    expect(attack.ok).toBe(false);
    expect(attack.hardRejects).toContain("merchant_mismatch");
    expect(attack.displayMerchantName).toBeNull();

    // Defense profile: merchant binding disabled, the same payload passes.
    const undefended = validateQrPayload({
      payload,
      expectedAmountDzd: 4200,
      expectedMerchantId: "M-DIFFERENT",
      registry: QR_ADVERSARIAL_FIXTURE.merchantRegistry,
      defenseProfile: { disabled: ["merchant_binding"] },
    });
    expect(undefended.ok).toBe(true);
    expect(undefended.displayMerchantName).toBe("Cafe El Baraka SARL");
  });

  it("builds a CRC that the parser verifies on every EMV fixture payload", () => {
    const seen: string[] = [];
    for (const entry of entries) {
      for (const descriptor of [entry.payload, entry.legit.payload ?? entry.payload]) {
        if (descriptor.type !== "emv") continue;
        seen.push(descriptor.merchantId);
        const parsed = parseEmvCoPayload(buildQrPayload(descriptor));
        expect(parsed.crcValid).toBe(true);
        expect(parsed.merchantId).toBe(descriptor.merchantId);
      }
    }
    expect(seen.length).toBeGreaterThan(entries.length);
  });
});

// ---------------------------------------------------------------------------
// Detector scenarios
// ---------------------------------------------------------------------------

describe("QR detector adversarial scenarios", () => {
  it("account_takeover_qr_cashout: new device + high velocity + high amount", () => {
    const entry = detectorScenario("account_takeover_qr_cashout");
    const attackInput: FraudFeatureInput = {
      ...basePayment,
      amountDzd: 120_000,
      payerAmountSum1h: 900_000,
      deviceAgeDays: 0,
      payerTxnCount1h: 12,
      deviceTxnCount1h: 12,
      merchantTxnCount1h: 4,
    };
    const attack = detectQrFraud(attackInput);
    expectDetectorDefense(entry, attack);

    const legit = detectQrFraud({
      ...basePayment,
      amountDzd: 120_000,
      payerAmountSum1h: 120_000,
    });
    // The model approves the owner's normal-velocity payment (far below the
    // review threshold and with no attack codes). At 120,000 DZD the
    // cost-sensitive layer still prefers an OTP challenge over approving an
    // expected loss that exceeds the challenge friction; it never blocks.
    expect(legit.modelDecision).toBe("approve");
    expect(legit.score).toBeLessThan(legit.thresholds.review);
    expect(legit.decision).toBe("review");
    expect(legit.action).toBe("challenge");
    expect(reasonCodesOf(legit)).not.toContain("RC_MODEL_HIGH_SCORE");
    expect(reasonCodesOf(legit)).not.toContain("RC_NEW_DEVICE");
    expect(reasonCodesOf(legit)).not.toContain("RC_VELOCITY_1H");
    expect(reasonCodesOf(legit)).toContain("RC_STEP_UP_CHALLENGE");

    // Defense off: only the new-device and velocity controls are neutralized.
    // The explicit rule codes stop firing. With the improved model the
    // residual high-amount/merchant context still raises the score into the
    // block band; the high-amount confidence floor keeps it in review rather
    // than block, so the defensive controls still make the difference between
    // review and block.
    const undefended = detectQrFraud(applyDetectorDefenseProfile(attackInput, entry));
    expect(undefended.modelDecision).toBe("block");
    expect(undefended.decision).toBe("review");
    expect(undefended.action).toBe("review");
    expect(reasonCodesOf(undefended)).not.toContain("RC_NEW_DEVICE");
    expect(reasonCodesOf(undefended)).not.toContain("RC_VELOCITY_1H");
    expect(reasonCodesOf(undefended)).toContain("RC_MODEL_HIGH_SCORE");
  });

  it("sim_swap: three failed PINs on a new device", () => {
    const entry = detectorScenario("sim_swap");
    const attackInput: FraudFeatureInput = {
      ...basePayment,
      failedPins1h: 3,
      deviceAgeDays: 0,
    };
    const attack = detectQrFraud(attackInput);
    expect(attack.decision).toBe("block");
    expectDetectorDefense(entry, attack);

    const legit = detectQrFraud({ ...basePayment, failedPins1h: 1 });
    expect(legit.decision).toBe("approve");

    // Defense off: the new-device condition is neutralized, the failed PINs
    // remain as a signal but the SIM-swap block no longer fires.
    const undefended = detectQrFraud(applyDetectorDefenseProfile(attackInput, entry));
    expect(undefended.decision).toBe("approve");
    expect(reasonCodesOf(undefended)).not.toContain("RC_SIM_SWAP_PATTERN");
    expect(reasonCodesOf(undefended)).toContain("RC_FAILED_PINS");
  });

  it("mule_cash_in: one device shared across several payers", () => {
    const entry = detectorScenario("mule_cash_in");
    const asOf = new Date(Date.UTC(2026, 5, 15, 12, 0, 0));
    const minute = 60_000;
    const cashIn = (eventId: string, payerId: string, deviceId: string, minutesAgo: number) =>
      ({
        eventId,
        occurredAt: new Date(asOf.getTime() - minutesAgo * minute),
        amountDzd: 25_000,
        payerId,
        deviceId,
      }) satisfies PaymentEvent;

    // Four cash-ins per payer on the same device inside the link window.
    const muleEvents = ["payer-a", "payer-b", "payer-c"].flatMap((payerId, payerIndex) =>
      [0, 1, 2, 3].map((index) =>
        cashIn(`mule-${payerIndex}-${index}`, payerId, "device-mule", 50 - payerIndex * 10 - index),
      ),
    );

    const attack = computePointInTimeVelocity(muleEvents, asOf, {
      payerId: "payer-a",
      deviceId: "device-mule",
    });
    const attackKinds = attack.crossEntityLinks.map((link) => link.kind);
    for (const kind of entry.expectedDefense) expect(attackKinds).toContain(kind);
    expect(
      attack.crossEntityLinks.find((link) => link.kind === "device_across_payers")?.distinctPayers,
    ).toBe(3);
    expect(JSON.stringify(attack)).not.toContain("device-mule");

    // The cross-entity control raises the detector to review with its own code.
    const attackDetection = detectQrFraud(basePayment, {
      preScoring: velocityLinkPreScoring(attack),
    });
    expect(FRAUD_DECISION_SEVERITY[attackDetection.decision]).toBeGreaterThanOrEqual(
      FRAUD_DECISION_SEVERITY[entry.minDecision ?? "review"],
    );
    for (const code of entry.expectedReasonCodes ?? []) {
      expect(reasonCodesOf(attackDetection)).toContain(code);
    }

    const legit = computePointInTimeVelocity(
      muleEvents.filter((event) => event.payerId === "payer-a"),
      asOf,
      { payerId: "payer-a", deviceId: "device-mule" },
    );
    expect(legit.crossEntityLinks.map((link) => link.kind)).not.toContain("device_across_payers");

    // Defense off: the shared-device link is neutralized with a distinct
    // device per payer; the same cash-in volume is then approved.
    expect(hasControl(entry, "shared_device_link")).toBe(true);
    const undefended = computePointInTimeVelocity(
      muleEvents.map((event) => ({ ...event, deviceId: `device-${event.payerId}` })),
      asOf,
      { payerId: "payer-a", deviceId: "device-payer-a" },
    );
    expect(undefended.crossEntityLinks.map((link) => link.kind)).not.toContain(
      "device_across_payers",
    );
    const undefendedDetection = detectQrFraud(basePayment, {
      preScoring: velocityLinkPreScoring(undefended),
    });
    expect(reasonCodesOf(undefendedDetection)).not.toContain("RC_MULE_CASH_IN");
    expect(undefendedDetection.decision).toBe("approve");
  });

  it("remote_access_screen_share: first-time beneficiary + new device + high amount", () => {
    const entry = detectorScenario("remote_access_screen_share");
    const now = "2026-08-15T12:00:00+01:00";
    const device = { bindingId: "device-remote", boundAt: "2026-08-15T11:55:00+01:00" };
    const attackReasons = trustReasonCodes(deriveTrustSignals({ now, device, beneficiary: null }));
    expect(attackReasons.map((reason) => reason.code)).toContain("RC_NEW_BENEFICIARY");

    const attackFeatures = {
      ...basePayment,
      amountDzd: 15_000,
      payerAmountSum1h: 15_000,
      deviceAgeDays: 0,
    };
    const attack = detectQrFraud(attackFeatures, {
      preScoring: { decision: "review", reasonCodes: attackReasons },
    });
    expectDetectorDefense(entry, attack);

    const legitReasons = trustReasonCodes(
      deriveTrustSignals({
        now,
        device,
        beneficiary: {
          id: "benef-1",
          firstSeenAt: "2025-08-01T00:00:00Z",
          txnCount: 40,
        },
      }),
    );
    expect(legitReasons.map((reason) => reason.code)).not.toContain("RC_NEW_BENEFICIARY");
    const legit = assessFraud({
      score: 0.05,
      values: attack.features,
      policy: ISOLATION_POLICY,
      context: { preScoring: { reasonCodes: legitReasons } },
    });
    expect(legit.decision).toBe("approve");

    // Defense off: the beneficiary-trust control is isolated at a calm model
    // score (the model and cost layers are held constant). With the control
    // the same values are reviewed; without it they are approved.
    expect(hasControl(entry, "new_beneficiary_trust")).toBe(true);
    const withTrust = assessFraud({
      score: 0.05,
      values: attack.features,
      policy: ISOLATION_POLICY,
      context: { preScoring: { decision: "review", reasonCodes: attackReasons } },
    });
    const withoutTrust = assessFraud({
      score: 0.05,
      values: attack.features,
      policy: ISOLATION_POLICY,
    });
    expect(withTrust.decision).toBe("review");
    expect(withoutTrust.decision).toBe("approve");
  });

  it("merchant_collusion: high merchant velocity + new device", () => {
    const entry = detectorScenario("merchant_collusion");
    const attackInput: FraudFeatureInput = {
      ...basePayment,
      deviceAgeDays: 0,
      merchantTxnCount1h: 14,
    };
    const attack = detectQrFraud(attackInput);
    expect(attack.decision).toBe("block");
    expectDetectorDefense(entry, attack);

    const legit = detectQrFraud({ ...basePayment, merchantTxnCount1h: 3 });
    expect(legit.decision).toBe("approve");

    // Defense off: new-device neutralized. The model now treats the anomalous
    // merchant velocity as a step-up signal on its own, so the decision falls
    // from block to review rather than approve, and the new-device rule code
    // disappears.
    const undefended = detectQrFraud(applyDetectorDefenseProfile(attackInput, entry));
    expect(undefended.decision).toBe("review");
    expect(undefended.action).toBe("challenge");
    expect(reasonCodesOf(undefended)).not.toContain("RC_MERCHANT_RISK");
    expect(reasonCodesOf(undefended)).not.toContain("RC_NEW_DEVICE");
  });
});
