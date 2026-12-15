// Pure safety rules: daily transaction limits, fraud-report normalisation and
// receipt-reference validation. No DB, network or framework imports so the
// boundaries are directly testable with `bun test`.

export const MS_PER_DAY = 86_400_000;

/** Default local-day offset used for the limit window (Africa/Algiers, UTC+1). */
export const DEFAULT_DAY_OFFSET_MINUTES = 60;

/**
 * Product-default daily outgoing limits, in minor units (centimes for DZD).
 *
 * These are TrustPay policy defaults for the simulation, not a statutory
 * figure: 50,000 DZD/day without KYC and 500,000 DZD/day with a basic KYC
 * level. A deployment can override the value from server configuration with
 * `TRUSTPAY_DAILY_TXN_LIMIT_MINOR`; the limit is enforced server-side by the
 * safety service before a payment is prepared.
 */
export const DAILY_LIMIT_BY_KYC_TIER: Readonly<Record<"none" | "basic", number>> = {
  none: 5_000_000,
  basic: 50_000_000,
};

export const DEFAULT_DAILY_LIMIT_MINOR = DAILY_LIMIT_BY_KYC_TIER.none;

/** Server configuration override for the daily limit (minor units). */
export const DAILY_LIMIT_OVERRIDE_ENV = "TRUSTPAY_DAILY_TXN_LIMIT_MINOR";

export const DEFAULT_LIMIT_CURRENCY = "DZD";

export function isMinorAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/** Policy limit for a KYC level; unknown levels get the unverified tier. */
export function dailyLimitForKycTier(tier: string | null | undefined): number {
  return tier === "basic" ? DAILY_LIMIT_BY_KYC_TIER.basic : DAILY_LIMIT_BY_KYC_TIER.none;
}

/**
 * Parse a server-config override. Only a positive safe integer of minor units
 * is accepted; anything else is ignored so a typo cannot disable the limit.
 */
export function parseDailyLimitOverride(raw: string | null | undefined): number | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^\d{1,15}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** Start of the local day containing `now`, for a fixed UTC offset. */
export function startOfLocalDay(now: Date, offsetMinutes = DEFAULT_DAY_OFFSET_MINUTES): Date {
  const offsetMs = offsetMinutes * 60_000;
  const shifted = now.getTime() + offsetMs;
  return new Date(Math.floor(shifted / MS_PER_DAY) * MS_PER_DAY - offsetMs);
}

export interface DailyLimitEvaluation {
  allowed: boolean;
  limitMinor: number;
  spentMinor: number;
  remainingMinor: number;
  projectedSpentMinor: number;
  exceededByMinor: number;
}

/**
 * Decide whether one more payment of `amountMinor` fits in the remaining
 * daily allowance. The boundary is inclusive: a payment that exactly uses the
 * remaining allowance is allowed. Invalid numbers never allow a payment.
 */
export function evaluateDailyLimit(input: {
  limitMinor: number;
  spentMinor: number;
  amountMinor: number;
}): DailyLimitEvaluation {
  const limitMinor = isMinorAmount(input.limitMinor) ? input.limitMinor : 0;
  const spentMinor = isMinorAmount(input.spentMinor) ? input.spentMinor : 0;
  const amountValid = isMinorAmount(input.amountMinor) && input.amountMinor > 0;
  const remainingMinor = Math.max(limitMinor - spentMinor, 0);
  const projectedSpentMinor = spentMinor + (amountValid ? input.amountMinor : 0);
  const allowed = amountValid && projectedSpentMinor <= limitMinor;
  return {
    allowed,
    limitMinor,
    spentMinor,
    remainingMinor,
    projectedSpentMinor,
    exceededByMinor: allowed ? 0 : Math.max(projectedSpentMinor - limitMinor, amountValid ? 0 : 1),
  };
}

const MAX_REPORTED_REASON_CODES = 12;

/**
 * Uppercase, trim and de-duplicate detector reason codes. Only
 * `[A-Z0-9_]` codes up to 64 characters survive, so free text or a raw
 * identifier can never be smuggled into the analyst-queue reason list.
 */
export function normalizeFraudReasonCodes(codes: readonly string[] | undefined): string[] {
  const seen = new Set<string>();
  for (const code of codes ?? []) {
    if (typeof code !== "string") continue;
    const normalized = code.trim().toUpperCase();
    if (!/^[A-Z0-9_]{1,64}$/.test(normalized)) continue;
    seen.add(normalized);
    if (seen.size >= MAX_REPORTED_REASON_CODES) break;
  }
  return [...seen];
}

const RECEIPT_REFERENCE_PATTERN = /^[A-Z0-9][A-Z0-9._:/-]{2,63}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Canonical receipt reference (invoice number or invoice id), or null. */
export function normalizeReceiptReference(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const compact = raw.trim().replace(/\s+/g, "").toUpperCase();
  if (!RECEIPT_REFERENCE_PATTERN.test(compact)) return null;
  return compact;
}

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}
