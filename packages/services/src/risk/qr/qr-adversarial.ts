// Executable QR adversarial scenario library, shared by the services test
// suite (`tests/qr-adversarial-scenarios.test.ts`) and the A10 lab runner.
//
// The fixture stores descriptors only: EMVCo payloads are built here (TLV +
// CRC-16/CCITT-FALSE) so no signed payload is hardcoded. Every scenario has
// three runs:
//   - attack: the defenses are on, the expected control must fire;
//   - legit: the same shape without the attack attribute, accepted;
//   - undefended: the same attack payload with ONLY the named defense(s)
//     switched off through `defenseProfile`, which must be accepted (the
//     attack succeeds). Attack inputs are never removed or rewritten.
//
// Pure module: no `server-only`, DB or network imports.

import fixtureJson from "./adversarial-fixtures.json";
import {
  crc16CcittFalse,
  validateQrPayload,
  type MerchantRegistryEntry,
  type QrDefense,
  type QrRejectCode,
  type QrValidationInput,
  type QrValidationResult,
} from "./qr-integrity";

export interface EmvPayloadDescriptor {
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

export interface UrlPayloadDescriptor {
  type: "url";
  raw: string;
}

export type QrPayloadDescriptor = EmvPayloadDescriptor | UrlPayloadDescriptor;

export interface QrDefenseProfileDescriptor {
  disabled?: string[];
}

export interface QrValidationDescriptor {
  expectedAmountDzd?: number;
  expectedMerchantName?: string;
  merchantNameConfirmed?: boolean;
  source?: "camera" | "gallery" | "url";
  now?: string;
  defenseProfile?: QrDefenseProfileDescriptor;
  registry?: MerchantRegistryEntry[];
}

export interface QrAdversarialScenario {
  id: string;
  scenario: string;
  attack: string;
  surface: "qr-validator";
  payload: QrPayloadDescriptor;
  validation?: QrValidationDescriptor;
  expectedDefense: QrRejectCode[];
  expectedReasonCodes: string[];
  expectedDefenseKind: "hard-reject" | "warning";
  afterConfirmation?: {
    description: string;
    validation?: QrValidationDescriptor;
    expectedDefense: QrRejectCode[];
    expectedDefenseKind: "hard-reject" | "warning";
  };
  defenseOff: {
    description: string;
    validation?: QrValidationDescriptor;
    registry?: MerchantRegistryEntry[];
  };
  legit: {
    description: string;
    payload?: QrPayloadDescriptor;
    validation?: QrValidationDescriptor;
  };
}

export interface DetectorAdversarialScenario {
  id: string;
  scenario: string;
  attack: string;
  surface: "detector" | "trust" | "velocity";
  expectedDefense: string[];
  expectedReasonCodes?: string[];
  minDecision?: "approve" | "review" | "block";
  /** Named detector controls the test harness neutralizes for the defense-off run. */
  defenseProfile?: string[];
  defenseOff: { description: string };
  legit: { description: string };
}

export type AdversarialScenario = QrAdversarialScenario | DetectorAdversarialScenario;

export interface QrAdversarialFixture {
  description: string;
  merchantRegistry: MerchantRegistryEntry[];
  now: string;
  scenarios: AdversarialScenario[];
}

export const QR_ADVERSARIAL_FIXTURE = fixtureJson as unknown as QrAdversarialFixture;
export const QR_ADVERSARIAL_REGISTRY: readonly MerchantRegistryEntry[] =
  QR_ADVERSARIAL_FIXTURE.merchantRegistry;

export function isQrValidatorScenario(entry: AdversarialScenario): entry is QrAdversarialScenario {
  return entry.surface === "qr-validator";
}

export function qrValidatorScenarios(): QrAdversarialScenario[] {
  return QR_ADVERSARIAL_FIXTURE.scenarios.filter(isQrValidatorScenario);
}

/** One EMVCo TLV field: 2-digit tag, 2-digit character length, value. */
function tlv(tag: string, value: string): string {
  return `${tag}${String([...value].length).padStart(2, "0")}${value}`;
}

const GUI = "dz.com.trustpay";

export function buildQrPayload(descriptor: QrPayloadDescriptor): string {
  if (descriptor.type === "url") return descriptor.raw;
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

export function qrValidationInput(
  payload: string,
  descriptor: QrValidationDescriptor = {},
): QrValidationInput {
  return {
    payload,
    registry: descriptor.registry ?? QR_ADVERSARIAL_REGISTRY,
    now: descriptor.now ?? QR_ADVERSARIAL_FIXTURE.now,
    ...(descriptor.expectedAmountDzd === undefined
      ? {}
      : { expectedAmountDzd: descriptor.expectedAmountDzd }),
    ...(descriptor.expectedMerchantName === undefined
      ? {}
      : { expectedMerchantName: descriptor.expectedMerchantName }),
    ...(descriptor.merchantNameConfirmed === undefined
      ? {}
      : { merchantNameConfirmed: descriptor.merchantNameConfirmed }),
    ...(descriptor.source === undefined ? {} : { source: descriptor.source }),
    ...(descriptor.defenseProfile === undefined
      ? {}
      : {
          defenseProfile: {
            disabled: (descriptor.defenseProfile.disabled ?? []) as QrDefense[],
          },
        }),
  };
}

export interface QrScenarioExecution {
  id: string;
  scenario: string;
  expectedDefense: readonly QrRejectCode[];
  expectedReasonCodes: readonly string[];
  attack: QrValidationResult;
  confirmed: QrValidationResult | null;
  legit: QrValidationResult;
  undefended: QrValidationResult;
}

export function scenarioById(id: string): QrAdversarialScenario {
  const found = qrValidatorScenarios().find((entry) => entry.id === id);
  if (!found) throw new Error(`missing QR adversarial scenario: ${id}`);
  return found;
}

/**
 * Runs the attack, the explicit-confirmation path (when defined), the legit
 * path and the defense-off path of one fixture entry. The defense-off input is
 * the same payload with only the named controls disabled.
 */
export const QR_ADVERSARIAL_LAB_SCENARIO = "qr_adversarial";

/** Verdict metadata for the A10 QR drill (not a `LabScenarioCode`). */
export const QR_ADVERSARIAL_LAB = {
  code: QR_ADVERSARIAL_LAB_SCENARIO,
  label: "QR adversarial library",
  description:
    "The QR attack shapes run through the real validator, with each named defense on and off.",
  ruleCodes: [] as readonly string[],
  expectedDefense:
    "QR defense profile (integrity, registry, amount binding, name comparison, collect/URL shape)",
  expectStopped: true,
} as const;

export interface QrLabStep {
  index: number;
  scenarioId: string;
  attack: string;
  decision: "allowed" | "blocked";
  ruleCode: string | null;
  amountMinor: number;
  hardRejects: QrRejectCode[];
  warnings: QrRejectCode[];
  message: string;
}

/**
 * One lab step per QR validator scenario. Defended runs use the normal
 * validation, defense-off runs use the same payload with only the named
 * control disabled by the defense profile.
 */
export function qrAdversarialLabSteps(defenseEnabled: boolean): QrLabStep[] {
  return qrValidatorScenarios().map((scenario, index) => {
    const execution = runQrAdversarialScenario(scenario.id);
    const outcome = defenseEnabled ? execution.attack : execution.undefended;
    const stopped = !outcome.ok;
    const codes = [...outcome.hardRejects, ...outcome.warnings];
    return {
      index: index + 1,
      scenarioId: scenario.id,
      attack: scenario.attack,
      decision: stopped ? "blocked" : "allowed",
      ruleCode: stopped ? (outcome.reasonCodes[0]?.code ?? null) : null,
      amountMinor: Math.round((outcome.boundAmountDzd ?? 0) * 100),
      hardRejects: [...outcome.hardRejects],
      warnings: [...outcome.warnings],
      message: `${scenario.id} [${scenario.scenario}] defense=${defenseEnabled ? "ON" : "OFF"} decision=${stopped ? "BLOCKED" : "ALLOWED"} codes=${codes.join(",") || "none"}`,
    };
  });
}

export function runQrAdversarialScenario(id: string): QrScenarioExecution {
  const entry = scenarioById(id);
  const payload = buildQrPayload(entry.payload);
  const attack = validateQrPayload(qrValidationInput(payload, entry.validation));
  const confirmed = entry.afterConfirmation
    ? validateQrPayload(qrValidationInput(payload, entry.afterConfirmation.validation))
    : null;
  const legit = validateQrPayload(
    qrValidationInput(buildQrPayload(entry.legit.payload ?? entry.payload), entry.legit.validation),
  );
  const undefended = validateQrPayload(
    qrValidationInput(payload, {
      ...entry.defenseOff.validation,
      ...(entry.defenseOff.registry === undefined ? {} : { registry: entry.defenseOff.registry }),
    }),
  );
  return {
    id: entry.id,
    scenario: entry.scenario,
    expectedDefense: entry.expectedDefense,
    expectedReasonCodes: entry.expectedReasonCodes,
    attack,
    confirmed,
    legit,
    undefended,
  };
}
