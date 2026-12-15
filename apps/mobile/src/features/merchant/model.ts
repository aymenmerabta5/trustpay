import { exponentForCurrency, parseMoney } from "@repo/kernel";

/** Simulated currencies with a seeded wallet per user. */
export const SIMULATED_CURRENCIES = ["DZD", "USD", "EUR", "MAD"] as const;
export type SimulatedCurrency = (typeof SIMULATED_CURRENCIES)[number];
export const SIMULATED_CURRENCY_OPTIONS = SIMULATED_CURRENCIES.map((currency) => ({
  label: currency,
  value: currency,
}));

/**
 * Minimum payout mirrored from the merchant service policy
 * (`@repo/services/merchant` MERCHANT_FEE_POLICY.minPayoutMinor) for the
 * client-side hint; the server enforces it authoritatively.
 */
export const MIN_PAYOUT_MINOR = 100;

export function formatMerchantAmount(
  amountMinor: number,
  currency: string,
  locale: string,
): string {
  const exponent = exponentForCurrency(currency);
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(
    amountMinor / 10 ** exponent,
  );
}

export function formatMerchantDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

/** Parses a user-typed decimal amount into integer minor units, or null. */
export function parseMerchantAmountMinor(text: string, currency: string): number | null {
  try {
    const money = parseMoney(text.trim().replace(",", "."), currency);
    return money.amountMinor > 0 ? money.amountMinor : null;
  } catch {
    return null;
  }
}

/** Decimal string for a minor-unit amount, suitable for an edit input. */
export function formatMerchantAmountInput(amountMinor: number, currency: string): string {
  const exponent = exponentForCurrency(currency);
  return (amountMinor / 10 ** exponent).toFixed(exponent);
}

/**
 * Client-side fee preview mirroring the server formula in
 * `@repo/services/merchant` pure.ts (`ceil(bps) + fixed`, capped so net
 * stays >= 1). Preview only — the server snapshots the authoritative fee.
 */
export function computeFeePreview(
  amountMinor: number,
  feeBps: number,
  feeFixedMinor: number,
): { feeMinor: number; netMinor: number } {
  const bpsFee = Math.ceil((amountMinor * feeBps) / 10_000);
  const feeMinor = Math.min(bpsFee + feeFixedMinor, Math.max(0, amountMinor - 1));
  return { feeMinor, netMinor: amountMinor - feeMinor };
}

/** Buyer-facing payment path for a product payment link. */
export function paymentLinkPath(slug: string): string {
  return `/pay/${slug}`;
}

/** A payer may pay an issued invoice unless they are its merchant owner. */
export function canPayInvoice(
  invoice: { status: string; payerUserId: string | null },
  merchant: { ownerUserId: string } | null,
  currentUserId: string | null,
): boolean {
  if (invoice.status !== "issued") return false;
  if (invoice.payerUserId) return invoice.payerUserId === currentUserId;
  return merchant?.ownerUserId !== currentUserId;
}

export function invoiceStatusKey(status: string): string {
  if (status === "draft") return "invoices.statusDraft";
  if (status === "issued") return "invoices.statusIssued";
  if (status === "paid") return "invoices.statusPaid";
  if (status === "voided") return "invoices.statusVoided";
  if (status === "processing") return "invoices.statusProcessing";
  return status;
}

export function productStatusKey(status: string): string {
  if (status === "active") return "products.statusActive";
  if (status === "archived") return "products.statusArchived";
  return "products.statusInactive";
}

/** Server error codes -> i18n keys under `merchantMobile.errors.*`. */
export const MERCHANT_ERROR_KEYS: Record<string, string> = {
  MERCHANT_INVALID_INPUT: "errors.invalidInput",
  MERCHANT_INVALID_AMOUNT: "errors.invalidAmount",
  MERCHANT_INVALID_FEE_SCHEDULE: "errors.invalidFeeSchedule",
  MERCHANT_NOT_FOUND: "errors.notFound",
  MERCHANT_PRODUCT_NOT_FOUND: "errors.notFound",
  MERCHANT_INVOICE_NOT_FOUND: "errors.notFound",
  MERCHANT_FORBIDDEN: "errors.forbidden",
  MERCHANT_SELF_PAYMENT: "errors.selfPayment",
  MERCHANT_SLUG_TAKEN: "errors.slugTaken",
  MERCHANT_SKU_TAKEN: "errors.skuTaken",
  MERCHANT_CONFLICT: "errors.conflict",
  MERCHANT_IDEMPOTENCY_CONFLICT: "errors.conflict",
  MERCHANT_INVOICE_NOT_PAYABLE: "errors.notPayable",
  MERCHANT_INVOICE_ALREADY_PAID: "errors.alreadyPaid",
  MERCHANT_PAYER_NOT_FOUND: "errors.payerNotFound",
  MERCHANT_INSUFFICIENT_FUNDS: "errors.insufficientFunds",
  MERCHANT_BELOW_PAYOUT_THRESHOLD: "errors.belowThreshold",
  MERCHANT_RISK_BLOCKED: "errors.riskBlocked",
  MERCHANT_RISK_CHALLENGE_REQUIRED: "errors.riskBlocked",
  MERCHANT_RISK_HOLD: "errors.riskBlocked",
  MERCHANT_UNAUTHENTICATED: "errors.unauthorized",
};

export function merchantErrorKey(code: string): string | undefined {
  return MERCHANT_ERROR_KEYS[code];
}

export function newIdempotencyKey(): string {
  const cryptoObject = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoObject?.randomUUID) return cryptoObject.randomUUID();
  return `merchant-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
