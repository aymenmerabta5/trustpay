// Trust and reputation signals for the TrustPay QR fraud detector.
//
// Pure module: no `server-only`, DB or network imports. Raw device, SIM,
// beneficiary and merchant history is reduced to numeric / categorical
// signals plus analyst-facing reason codes.
//
// Data-quality decisions (inputs are caller-supplied history, not live rows):
//   - A malformed timestamp throws. Silently dropping it would turn a data bug
//     into unearned trust.
//   - A future timestamp is clamped to "0 days ago". Clock skew must never make
//     a device look old, a SIM change look stale, or a beneficiary look
//     established. A future beneficiary firstSeenAt is not "seen before" (it
//     has not happened yet), so it takes the conservative new-beneficiary path.
//   - Ages are whole days (floored): anything earlier today reports 0 days.
//   - Zone-less ISO timestamps are read as UTC (via `parseInstant`), never as
//     host-local time, so a trust window cannot shift with the server timezone.
//   - Counts are clamped to >= 0. The beneficiary fraud rate is clamped to
//     [0, 1] rather than dropped when confirmed frauds exceed the transaction
//     count: an inconsistent count is a data-quality gap, and dropping the
//     rate would hide the fraud signal. The merchant complaint rate is null
//     when there is no 30-day transaction volume, because a missing
//     denominator makes the rate unknown, not zero.
//   - Identifiers are sha256-hashed and never emitted in clear; beneficiary
//     and merchant identifiers are not carried into the signals at all, only
//     their aggregate history.

import { createHash } from "node:crypto";

import { parseInstant } from "../instant";
import type { FraudReasonCode } from "./policy";

export type MerchantTrustTier = "trusted" | "standard" | "watch" | "high_risk";

export interface DeviceIntegritySignals {
  attested: boolean;
  emulator: boolean;
  rooted: boolean;
  hookDetected: boolean;
}

export interface BeneficiaryHistory {
  id: string;
  firstSeenAt?: Date | string | null;
  txnCount?: number;
  confirmedFraudCount?: number;
  /** Present in the payer's trusted contacts list (point-in-time). */
  trusted?: boolean;
}

export interface MerchantReputation {
  id: string;
  trustTier?: MerchantTrustTier;
  complaintCount30d?: number;
  txnCount30d?: number;
  trusted?: boolean;
}

export interface TrustSignalInput {
  now: Date | string;
  device: {
    bindingId?: string | null;
    boundAt?: Date | string | null;
    integrity?: DeviceIntegritySignals | null;
  };
  simChangedAt?: Date | string | null;
  beneficiary?: BeneficiaryHistory | null;
  merchant?: MerchantReputation | null;
}

export interface TrustSignals {
  deviceBindingIdHash: string | null;
  deviceBound: 0 | 1;
  deviceBoundAgeDays: number | null;
  simChangedRecently: 0 | 1;
  simChangedAgeDays: number | null;
  deviceIntegrity: DeviceIntegritySignals;
  beneficiarySeenBefore: 0 | 1;
  beneficiaryAgeDays: number | null;
  beneficiaryTxnCount: number;
  beneficiaryFraudRate: number | null;
  /** The counterparty is in the payer's trusted contacts list. */
  beneficiaryTrusted: 0 | 1;
  merchantTrustTier: MerchantTrustTier;
  merchantComplaintRate30d: number | null;
  merchantTrusted: 0 | 1;
}

/** Milliseconds in one day. */
export const MS_PER_DAY = 86_400_000;

/** A SIM change inside this window marks the payment as a recent SIM change. */
export const SIM_CHANGE_TRUST_WINDOW_DAYS = 7;

/** Known beneficiaries younger than this are still "young" for reason codes. */
export const YOUNG_BENEFICIARY_MAX_AGE_DAYS = 7;

/** 30-day merchant complaint rate that triggers RC_MERCHANT_REPUTATION. */
export const MERCHANT_COMPLAINT_RATE_THRESHOLD = 0.05;

const MERCHANT_TRUST_TIERS: readonly MerchantTrustTier[] = [
  "trusted",
  "standard",
  "watch",
  "high_risk",
];

/** Stable sha256 hex digest; the only identifier form this module emits. */
export function hashTrustIdentifier(identifier: string): string {
  return createHash("sha256").update(identifier, "utf8").digest("hex");
}

function toEpochMs(value: Date | string, field: string): number {
  try {
    return parseInstant(value).getTime();
  } catch {
    throw new Error(`${field} is not a valid timestamp`);
  }
}

/** Whole days between `thenMs` and `nowMs`; future timestamps clamp to 0. */
function ageInDays(nowMs: number, thenMs: number): number {
  return Math.floor(Math.max(0, nowMs - thenMs) / MS_PER_DAY);
}

function nonNegative(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 0;
  return Math.max(0, value);
}

function integrityOf(integrity: DeviceIntegritySignals | null | undefined): DeviceIntegritySignals {
  return {
    attested: integrity?.attested === true,
    emulator: integrity?.emulator === true,
    rooted: integrity?.rooted === true,
    hookDetected: integrity?.hookDetected === true,
  };
}

function trustTierOf(tier: MerchantTrustTier | undefined): MerchantTrustTier {
  if (tier === undefined) return "standard";
  if (!MERCHANT_TRUST_TIERS.includes(tier)) {
    throw new Error(`Unknown merchant trust tier: ${String(tier)}`);
  }
  return tier;
}

export function deriveTrustSignals(input: TrustSignalInput): TrustSignals {
  const nowMs = toEpochMs(input.now, "now");

  const rawBindingId = input.device.bindingId ?? null;
  const bindingId =
    typeof rawBindingId === "string" && rawBindingId.length > 0 ? rawBindingId : null;
  const boundAtMs =
    input.device.boundAt == null ? null : toEpochMs(input.device.boundAt, "device.boundAt");

  const simChangedAtMs =
    input.simChangedAt == null ? null : toEpochMs(input.simChangedAt, "simChangedAt");
  const simChangedAgeDays = simChangedAtMs === null ? null : ageInDays(nowMs, simChangedAtMs);

  const beneficiary = input.beneficiary ?? null;
  const firstSeenAtMs =
    beneficiary?.firstSeenAt == null
      ? null
      : toEpochMs(beneficiary.firstSeenAt, "beneficiary.firstSeenAt");
  const beneficiaryTxnCount = nonNegative(beneficiary?.txnCount);
  const confirmedFraudCount = nonNegative(beneficiary?.confirmedFraudCount);

  const merchant = input.merchant ?? null;
  const merchantTxnCount30d = nonNegative(merchant?.txnCount30d);
  const merchantComplaintCount30d = nonNegative(merchant?.complaintCount30d);

  return {
    deviceBindingIdHash: bindingId === null ? null : hashTrustIdentifier(bindingId),
    deviceBound: bindingId !== null && boundAtMs !== null ? 1 : 0,
    deviceBoundAgeDays: boundAtMs === null ? null : ageInDays(nowMs, boundAtMs),
    simChangedRecently:
      simChangedAgeDays !== null && simChangedAgeDays < SIM_CHANGE_TRUST_WINDOW_DAYS ? 1 : 0,
    simChangedAgeDays,
    deviceIntegrity: integrityOf(input.device.integrity),
    beneficiarySeenBefore: firstSeenAtMs !== null && firstSeenAtMs < nowMs ? 1 : 0,
    beneficiaryAgeDays: firstSeenAtMs === null ? null : ageInDays(nowMs, firstSeenAtMs),
    beneficiaryTxnCount,
    // Clamped to [0, 1]: confirmed frauds above the transaction count are a
    // data-quality gap, not a reason to emit a rate above 100% or to drop it.
    beneficiaryFraudRate:
      beneficiary !== null && beneficiaryTxnCount > 0
        ? Math.min(confirmedFraudCount / beneficiaryTxnCount, 1)
        : null,
    beneficiaryTrusted: beneficiary?.trusted === true ? 1 : 0,
    merchantTrustTier: trustTierOf(merchant?.trustTier),
    // No 30-day transaction volume means no denominator: unknown, not zero.
    merchantComplaintRate30d:
      merchant === null || merchantTxnCount30d === 0
        ? null
        : merchantComplaintCount30d / merchantTxnCount30d,
    merchantTrusted: merchant?.trusted === true ? 1 : 0,
  };
}

/**
 * Analyst-facing reason codes derived from the trust signals.
 *
 * `RC_TRUSTED_MERCHANT` is informational (source "signal"), not a risk. A
 * missing beneficiary is reported as new: no history is not evidence of trust.
 */
export function trustReasonCodes(signals: TrustSignals): FraudReasonCode[] {
  const reasons: FraudReasonCode[] = [];

  if (signals.beneficiarySeenBefore === 0) {
    reasons.push({
      code: "RC_NEW_BENEFICIARY",
      label: "New beneficiary",
      detail: "No prior history for this beneficiary; the first payment is unverified.",
      source: "signal",
    });
  } else if (
    signals.beneficiaryAgeDays !== null &&
    signals.beneficiaryAgeDays < YOUNG_BENEFICIARY_MAX_AGE_DAYS
  ) {
    reasons.push({
      code: "RC_YOUNG_BENEFICIARY",
      label: "Young beneficiary",
      detail: "This beneficiary was added recently, so its history is still short.",
      source: "signal",
    });
  }

  if (signals.simChangedRecently === 1) {
    reasons.push({
      code: "RC_SIM_CHANGED",
      label: "SIM changed recently",
      detail: "The SIM card linked to this account changed recently.",
      source: "signal",
    });
  }

  if (signals.deviceBound === 0) {
    reasons.push({
      code: "RC_DEVICE_UNBOUND",
      label: "Device not bound",
      detail: "The paying device has no confirmed binding to this account.",
      source: "signal",
    });
  }

  const integrity = signals.deviceIntegrity;
  if (integrity.emulator || integrity.rooted || integrity.hookDetected) {
    reasons.push({
      code: "RC_DEVICE_INTEGRITY",
      label: "Device integrity failure",
      detail: "The device did not pass its security checks.",
      source: "signal",
    });
  }

  const complaintRate = signals.merchantComplaintRate30d;
  if (
    signals.merchantTrustTier === "high_risk" ||
    (complaintRate !== null && complaintRate >= MERCHANT_COMPLAINT_RATE_THRESHOLD)
  ) {
    reasons.push({
      code: "RC_MERCHANT_REPUTATION",
      label: "Merchant reputation risk",
      detail: "This merchant has a poor recent complaint record.",
      source: "signal",
    });
  }

  if (signals.merchantTrusted === 1) {
    reasons.push({
      code: "RC_TRUSTED_MERCHANT",
      label: "Trusted merchant",
      detail: "Merchant is marked trusted; positive signal, not a risk.",
      source: "signal",
    });
  }

  if (signals.beneficiaryTrusted === 1) {
    reasons.push({
      code: "RC_TRUSTED_BENEFICIARY",
      label: "Trusted beneficiary",
      detail: "The beneficiary is in the payer's trusted contacts list.",
      source: "signal",
    });
  }

  return reasons;
}
