// Executable QR adversarial scenario library.
//
// Every scenario in `fixtures/qr-adversarial-scenarios.json` asserts both
// sides of the contract:
//   - the defense fires (validator hard reject / warning, or detector decision
//     at least review with the expected reason code), and
//   - the legitimate-customer path with the same shape but without the attack
//     attribute is accepted (no hard reject; the detector approves or does not
//     raise the attack reason).
// It also records a "defense off" comparison: the same payload passes parsing
// when the registry check / amount binding / expected-name check is bypassed,
// and the detector baseline without the hard rule or preScoring is less severe.
//
// EMVCo payloads are built programmatically (TLV helper + crc16CcittFalse);
// the fixture only stores descriptors and expected codes.

import { describe, expect, it } from "bun:test";

import fixtureJson from "./fixtures/qr-adversarial-scenarios.json";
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
  crc16CcittFalse,
  parseEmvCoPayload,
  validateQrPayload,
  type MerchantRegistryEntry,
  type QrValidationInput,
  type QrValidationResult,
} from "../src/risk/qr/qr-integrity";

// ---------------------------------------------------------------------------
// Fixture contract
// ---------------------------------------------------------------------------

interface EmvPayloadDescriptor {
  type: "emv";
  pointOfInitiation: "11" | "12";
  merchantId: string;
  merchantName: string;
  merchantCity?: string;
  mcc?: string;
  amountDzd?: number;
  currency?: string;
  countryCode?: string;
  collect?: boolean;
}

interface UrlPayloadDescriptor {
  type: "url";
  raw: string;
}

type PayloadDescriptor = EmvPayloadDescriptor | UrlPayloadDescriptor;

interface ValidationDescriptor {
  expectedAmountDzd?: number;
  expectedMerchantName?: string;
  source?: "camera" | "gallery" | "url";
  registry?: MerchantRegistryEntry[];
}

interface QrScenarioEntry {
  id: string;
  scenario: string;
  attack: string;
  surface: "qr-validator";
  payload: PayloadDescriptor;
  validation?: ValidationDescriptor;
  expectedDefense: string[];
  expectedReasonCodes: string[];
  expectedDefenseKind: "hard-reject" | "warning";
  defenseOff: {
    description: string;
    validation?: ValidationDescriptor;
    registry?: MerchantRegistryEntry[];
    parseOnly?: boolean;
  };
  legit: { description: string; payload?: PayloadDescriptor; validation?: ValidationDescriptor };
}

interface DetectorScenarioEntry {
  id: string;
  scenario: string;
  attack: string;
  surface: "detector" | "trust";
  expectedDefense: string[];
  minDecision: FraudDecisionValue;
  defenseOff: { description: string };
  legit: { description: string };
}

interface VelocityScenarioEntry {
  id: string;
  scenario: string;
  attack: string;
  surface: "velocity";
  expectedDefense: string[];
  defenseOff: { description: string };
  legit: { description: string };
}

type ScenarioEntry = QrScenarioEntry | DetectorScenarioEntry | VelocityScenarioEntry;

interface QrAdversarialFixture {
  description: string;
  merchantRegistry: MerchantRegistryEntry[];
  scenarios: ScenarioEntry[];
}

const fixture = fixtureJson as unknown as QrAdversarialFixture;
const REGISTRY = fixture.merchantRegistry;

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

function scenarioById(id: string): ScenarioEntry {
  const found = fixture.scenarios.find((entry) => entry.id === id);
  if (!found) throw new Error(`missing fixture scenario: ${id}`);
  return found;
}

function detectorScenario(id: string): DetectorScenarioEntry {
  const entry = scenarioById(id);
  if (entry.surface !== "detector" && entry.surface !== "trust") {
    throw new Error(`${id} is not a detector scenario`);
  }
  return entry;
}

function velocityScenario(id: string): VelocityScenarioEntry {
  const entry = scenarioById(id);
  if (entry.surface !== "velocity") throw new Error(`${id} is not a velocity scenario`);
  return entry;
}

// ---------------------------------------------------------------------------
// EMVCo payload builder
// ---------------------------------------------------------------------------

const GUI = "dz.com.trustpay";

/** One EMVCo TLV field: 2-digit tag, 2-digit character length, value. */
function tlv(tag: string, value: string): string {
  const length = [...value].length;
  return `${tag}${String(length).padStart(2, "0")}${value}`;
}

function buildEmvPayload(descriptor: EmvPayloadDescriptor): string {
  const template = [
    tlv("00", GUI),
    tlv("01", descriptor.merchantId),
    ...(descriptor.collect ? [tlv("05", "collect")] : []),
  ].join("");
  const fields = [
    tlv("00", "01"),
    tlv("01", descriptor.pointOfInitiation),
    tlv("26", template),
    tlv("52", descriptor.mcc ?? "5411"),
    ...(descriptor.currency === undefined ? [] : [tlv("53", descriptor.currency)]),
    ...(descriptor.amountDzd === undefined ? [] : [tlv("54", descriptor.amountDzd.toFixed(2))]),
    tlv("58", descriptor.countryCode ?? "DZ"),
    tlv("59", descriptor.merchantName),
    tlv("60", descriptor.merchantCity ?? "Alger"),
  ].join("");
  const signed = `${fields}6304`;
  return `${signed}${crc16CcittFalse(signed)}`;
}

function buildPayload(descriptor: PayloadDescriptor): string {
  return descriptor.type === "url" ? descriptor.raw : buildEmvPayload(descriptor);
}

function validationInput(
  payload: string,
  descriptor: ValidationDescriptor = {},
): QrValidationInput {
  return {
    payload,
    registry: descriptor.registry ?? REGISTRY,
    ...(descriptor.expectedAmountDzd === undefined
      ? {}
      : { expectedAmountDzd: descriptor.expectedAmountDzd }),
    ...(descriptor.expectedMerchantName === undefined
      ? {}
      : { expectedMerchantName: descriptor.expectedMerchantName }),
    ...(descriptor.source === undefined ? {} : { source: descriptor.source }),
  };
}

function firedCodes(result: QrValidationResult): string[] {
  return [...result.hardRejects, ...result.warnings];
}

function expectQrDefense(entry: QrScenarioEntry, result: QrValidationResult): void {
  const fired = firedCodes(result);
  for (const code of entry.expectedDefense) expect(fired).toContain(code);
  if (entry.expectedDefenseKind === "hard-reject") {
    expect(result.ok).toBe(false);
    for (const code of entry.expectedDefense) expect(result.hardRejects).toContain(code);
  } else {
    for (const code of entry.expectedDefense) expect(result.warnings).toContain(code);
  }
  const reasons = result.reasonCodes.map((reason) => reason.code);
  for (const code of entry.expectedReasonCodes) expect(reasons).toContain(code);
}

function expectNoQrDefense(entry: QrScenarioEntry, result: QrValidationResult): void {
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
  entry: DetectorScenarioEntry,
  result: { decision: FraudDecisionValue; reasonCodes: readonly { code: string }[] },
): void {
  expect(FRAUD_DECISION_SEVERITY[result.decision]).toBeGreaterThanOrEqual(
    FRAUD_DECISION_SEVERITY[entry.minDecision],
  );
  const codes = reasonCodesOf(result);
  for (const code of entry.expectedDefense) expect(codes).toContain(code);
}

function expectNoDetectorDefense(
  entry: DetectorScenarioEntry,
  result: { reasonCodes: readonly { code: string }[] },
): void {
  const codes = reasonCodesOf(result);
  for (const code of entry.expectedDefense) expect(codes).not.toContain(code);
}

function expectLowerSeverity(
  attack: { decision: FraudDecisionValue },
  defenseOff: { decision: FraudDecisionValue },
): void {
  expect(FRAUD_DECISION_SEVERITY[defenseOff.decision]).toBeLessThan(
    FRAUD_DECISION_SEVERITY[attack.decision],
  );
}

// ---------------------------------------------------------------------------
// Library coverage
// ---------------------------------------------------------------------------

describe("QR adversarial scenario library", () => {
  it("maps every required attack to at least one fixture entry", () => {
    const covered = new Set(fixture.scenarios.map((entry) => entry.scenario));
    for (const scenario of REQUIRED_SCENARIOS) expect(covered.has(scenario)).toBe(true);
  });

  it("has unique ids and a non-empty defense for every entry", () => {
    const ids = fixture.scenarios.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of fixture.scenarios) {
      expect(entry.expectedDefense.length).toBeGreaterThan(0);
      expect(entry.attack.length).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// QR validator scenarios
// ---------------------------------------------------------------------------

describe("QR validator adversarial scenarios", () => {
  const entries = fixture.scenarios.filter(
    (entry): entry is QrScenarioEntry => entry.surface === "qr-validator",
  );

  for (const entry of entries) {
    it(`${entry.id}: ${entry.attack}`, () => {
      const attack = validateQrPayload(
        validationInput(buildPayload(entry.payload), entry.validation),
      );
      expectQrDefense(entry, attack);

      // Same shape, attack attribute removed: accepted.
      const legit = validateQrPayload(
        validationInput(buildPayload(entry.legit.payload ?? entry.payload), entry.legit.validation),
      );
      expectNoQrDefense(entry, legit);

      // Defense off: the same payload must still parse / validate when the
      // specific control is bypassed, proving the attack is stopped by the
      // control and not by an unparseable fixture.
      if (entry.defenseOff.parseOnly) {
        const parsed = parseEmvCoPayload(buildPayload(entry.payload));
        expect(parsed.kind).not.toBe("unknown");
        if (entry.payload.type === "emv") expect(parsed.crcValid).toBe(true);
      } else {
        const defenseOff = validateQrPayload(
          validationInput(buildPayload(entry.payload), {
            ...entry.defenseOff.validation,
            ...(entry.defenseOff.registry === undefined
              ? {}
              : { registry: entry.defenseOff.registry }),
          }),
        );
        expect(defenseOff.ok).toBe(true);
        for (const code of entry.expectedDefense) {
          expect(firedCodes(defenseOff)).not.toContain(code);
        }
      }
    });
  }

  it("builds a CRC that the parser verifies on every EMV fixture payload", () => {
    for (const entry of entries) {
      if (entry.payload.type !== "emv") continue;
      const parsed = parseEmvCoPayload(buildPayload(entry.payload));
      expect(parsed.crcValid).toBe(true);
      expect(parsed.merchantId).toBe(entry.payload.merchantId);
    }
  });
});

// ---------------------------------------------------------------------------
// Detector scenarios
// ---------------------------------------------------------------------------

describe("QR detector adversarial scenarios", () => {
  it("account_takeover_qr_cashout: new device + high velocity + high amount", () => {
    const entry = detectorScenario("account_takeover_qr_cashout");
    const attack = detectQrFraud({
      ...basePayment,
      amountDzd: 120_000,
      payerAmountSum1h: 900_000,
      deviceAgeDays: 0,
      payerTxnCount1h: 12,
      deviceTxnCount1h: 12,
      merchantTxnCount1h: 4,
    });
    expectDetectorDefense(entry, attack);

    const legit = detectQrFraud({
      ...basePayment,
      amountDzd: 120_000,
      payerAmountSum1h: 120_000,
    });
    expect(legit.decision).toBe("approve");
    expectNoDetectorDefense(entry, legit);

    // Defense off: the same high amount without the new-device and velocity
    // signals is approved instead of blocked.
    const defenseOff = detectQrFraud({
      ...basePayment,
      amountDzd: 120_000,
      payerAmountSum1h: 120_000,
    });
    expect(reasonCodesOf(defenseOff)).not.toContain("RC_NEW_DEVICE");
    expect(reasonCodesOf(defenseOff)).not.toContain("RC_VELOCITY_1H");
    expectLowerSeverity(attack, defenseOff);
  });

  it("sim_swap: three failed PINs on a new device", () => {
    const entry = detectorScenario("sim_swap");
    const attack = detectQrFraud({ ...basePayment, failedPins1h: 3, deviceAgeDays: 0 });
    expect(attack.decision).toBe("block");
    expectDetectorDefense(entry, attack);

    const legit = detectQrFraud({ ...basePayment, failedPins1h: 1 });
    expect(legit.decision).toBe("approve");
    expectNoDetectorDefense(entry, legit);

    // Defense off: the same failed PIN count on a known device no longer
    // matches the SIM-swap shape and is approved.
    const defenseOff = detectQrFraud({ ...basePayment, failedPins1h: 3 });
    expectNoDetectorDefense(entry, defenseOff);
    expectLowerSeverity(attack, defenseOff);
  });

  it("mule_cash_in: one device shared across several payers", () => {
    const entry = velocityScenario("mule_cash_in");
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

    const attack = computePointInTimeVelocity(
      [
        cashIn("e1", "payer-a", "device-mule", 50),
        cashIn("e2", "payer-b", "device-mule", 40),
        cashIn("e3", "payer-c", "device-mule", 30),
      ],
      asOf,
      { payerId: "payer-a", deviceId: "device-mule" },
    );
    const attackKinds = attack.crossEntityLinks.map((link) => link.kind);
    for (const kind of entry.expectedDefense) expect(attackKinds).toContain(kind);
    expect(
      attack.crossEntityLinks.find((link) => link.kind === "device_across_payers")?.distinctPayers,
    ).toBe(3);
    expect(JSON.stringify(attack)).not.toContain("device-mule");

    const legit = computePointInTimeVelocity(
      [
        cashIn("e1", "payer-a", "device-a", 50),
        cashIn("e2", "payer-a", "device-a", 40),
        cashIn("e3", "payer-a", "device-a", 30),
      ],
      asOf,
      { payerId: "payer-a", deviceId: "device-a" },
    );
    expect(legit.crossEntityLinks.map((link) => link.kind)).not.toContain("device_across_payers");

    // Defense off: same cash-in pattern with a distinct device per payer.
    const defenseOff = computePointInTimeVelocity(
      [
        cashIn("e1", "payer-a", "device-a", 50),
        cashIn("e2", "payer-b", "device-b", 40),
        cashIn("e3", "payer-c", "device-c", 30),
      ],
      asOf,
      { payerId: "payer-a", deviceId: "device-a" },
    );
    expect(defenseOff.crossEntityLinks.map((link) => link.kind)).not.toContain(
      "device_across_payers",
    );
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
    const legit = detectQrFraud(attackFeatures, {
      preScoring: { reasonCodes: legitReasons },
    });
    expectNoDetectorDefense(entry, legit);

    // Defense off: isolate the trust preScoring at a calm model score. With the
    // same feature values the new-beneficiary control turns an approve into a
    // review; the model independently blocks the new-device shape.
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
    expectLowerSeverity(withTrust, withoutTrust);
  });

  it("merchant_collusion: high merchant velocity + new device", () => {
    const entry = detectorScenario("merchant_collusion");
    const attack = detectQrFraud({
      ...basePayment,
      deviceAgeDays: 0,
      merchantTxnCount1h: 14,
    });
    expect(attack.decision).toBe("block");
    expectDetectorDefense(entry, attack);

    const legit = detectQrFraud({ ...basePayment, merchantTxnCount1h: 3 });
    expect(legit.decision).toBe("approve");
    expectNoDetectorDefense(entry, legit);

    // Defense off: same merchant velocity on a known device drops to review.
    const defenseOff = detectQrFraud({ ...basePayment, merchantTxnCount1h: 14 });
    expectNoDetectorDefense(entry, defenseOff);
    expectLowerSeverity(attack, defenseOff);
  });
});
