import { MerchantError } from "./errors";

/**
 * Pure merchant policy: fee schedule, settlement math, payout threshold,
 * invoice numbering, and product payment-link slugs. No `server-only`/DB
 * imports so this is directly `bun test`-able.
 *
 * Fee model (docs/trustpay/LEDGER.md, frozen merchants columns):
 * `feeMinor = ceil(amountMinor * feeBps / 10_000) + feeFixedMinor`, stored
 * snapshotted on every invoice/checkout row at creation time so later
 * schedule or price edits never rewrite history. `netMinor = gross - fee`
 * settles to the merchant payout wallet; the fee leg posts to the
 * `fee_revenue` system wallet. A05 (checkout) applies the same
 * columns/formula at checkout time — integrator aligns any drift here.
 */
export const MERCHANT_FEE_POLICY = {
  /** Default merchant fee in basis points (2.9%). */
  defaultFeeBps: 290,
  /** Default fixed fee in minor units ($0.30). */
  defaultFeeFixedMinor: 30,
  /** Maximum configurable fee in basis points (100%). */
  maxFeeBps: 10_000,
  /** Payouts below this amount (minor units, $1.00) are rejected. */
  minPayoutMinor: 100,
} as const;

export function normalizeCurrencyCode(currency: string): string {
  const normalized = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) {
    throw new MerchantError("MERCHANT_INVALID_CURRENCY", "Currency code is invalid");
  }
  return normalized;
}

export function assertPositiveAmountMinor(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new MerchantError(
      "MERCHANT_INVALID_AMOUNT",
      "Amount must be a positive integer number of minor units",
    );
  }
}

export function assertNonNegativeIntegerMinor(amountMinor: number, field: string): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new MerchantError(
      "MERCHANT_INVALID_AMOUNT",
      `${field} must be a non-negative integer number of minor units`,
    );
  }
}

export function validateFeeSchedule(feeBps: number, feeFixedMinor: number): void {
  if (!Number.isSafeInteger(feeBps) || feeBps < 0 || feeBps > MERCHANT_FEE_POLICY.maxFeeBps) {
    throw new MerchantError(
      "MERCHANT_INVALID_FEE_SCHEDULE",
      "Fee basis points must be an integer between 0 and 10000",
    );
  }
  assertNonNegativeIntegerMinor(feeFixedMinor, "Fixed fee");
}

export interface MerchantFeeQuote {
  /** Gross amount charged to the payer, in minor units. */
  amountMinor: number;
  /** Platform fee snapshotted from the merchant schedule. */
  feeMinor: number;
  /** Amount settling to the merchant (`amountMinor - feeMinor`). */
  netMinor: number;
}

/**
 * Computes the settlement split for a gross merchant amount.
 *
 * The bps portion rounds up (platform-favouring, matches the frozen
 * ledger examples). The total fee is capped at `amountMinor - 1` so the
 * net settlement is always at least 1 minor unit — a $0.01 sale with the
 * default $0.30 fixed fee yields a zero fee rather than a negative net.
 * BigInt arithmetic keeps the multiplication exact for any safe-integer
 * gross amount.
 */
export function computeMerchantFee(input: {
  amountMinor: number;
  feeBps: number;
  feeFixedMinor: number;
}): MerchantFeeQuote {
  assertPositiveAmountMinor(input.amountMinor);
  validateFeeSchedule(input.feeBps, input.feeFixedMinor);
  const bpsFee = (BigInt(input.amountMinor) * BigInt(input.feeBps) + 9_999n) / 10_000n;
  const uncapped = bpsFee + BigInt(input.feeFixedMinor);
  const cap = BigInt(input.amountMinor) - 1n;
  const fee = uncapped > cap ? cap : uncapped;
  const feeMinor = Number(fee);
  if (!Number.isSafeInteger(feeMinor) || feeMinor < 0) {
    throw new MerchantError("MERCHANT_INVALID_FEE_SCHEDULE", "Computed fee is invalid");
  }
  return {
    amountMinor: input.amountMinor,
    feeMinor,
    netMinor: input.amountMinor - feeMinor,
  };
}

/** Alias emphasising the gross -> fee -> net settlement reading. */
export function computeSettlement(input: {
  amountMinor: number;
  feeBps: number;
  feeFixedMinor: number;
}): MerchantFeeQuote {
  return computeMerchantFee(input);
}

export function isAbovePayoutThreshold(amountMinor: number): boolean {
  return Number.isSafeInteger(amountMinor) && amountMinor >= MERCHANT_FEE_POLICY.minPayoutMinor;
}

export function assertPayoutThreshold(amountMinor: number): void {
  assertPositiveAmountMinor(amountMinor);
  if (!isAbovePayoutThreshold(amountMinor)) {
    throw new MerchantError(
      "MERCHANT_BELOW_PAYOUT_THRESHOLD",
      `Payout amount is below the minimum of ${MERCHANT_FEE_POLICY.minPayoutMinor} minor units`,
      { meta: { minPayoutMinor: MERCHANT_FEE_POLICY.minPayoutMinor } },
    );
  }
}

/** Sequential invoice numbers are per-merchant, zero-padded: INV-000001. */
export function invoiceNumberForSequence(sequence: number): string {
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new MerchantError("MERCHANT_INVALID_INPUT", "Invoice sequence is invalid");
  }
  return `INV-${String(sequence).padStart(6, "0")}`;
}

/**
 * Deterministic payment-link slug minted for a product (A05 links table).
 * The slug is the join key between products and `payment_links` because
 * the frozen link schema has no product column.
 */
export function productPaymentLinkSlug(productId: string): string {
  const trimmed = productId.trim();
  if (!trimmed) {
    throw new MerchantError("MERCHANT_INVALID_INPUT", "Product id is required");
  }
  return `product-${trimmed}`;
}

/** Business slugs are lower-case `[a-z0-9-]` starting alphanumeric. */
export function normalizeMerchantSlug(slug: string): string {
  const normalized = slug.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{2,63}$/.test(normalized)) {
    throw new MerchantError(
      "MERCHANT_INVALID_INPUT",
      "Merchant slug must be 3-64 characters of letters, numbers and hyphens",
    );
  }
  return normalized;
}
