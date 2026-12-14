// Leaf module: no `server-only` import so pure.ts can load it in bun tests.

export const MERCHANT_ERROR_CODES = [
  "MERCHANT_UNAUTHENTICATED",
  "MERCHANT_INVALID_INPUT",
  "MERCHANT_INVALID_AMOUNT",
  "MERCHANT_INVALID_CURRENCY",
  "MERCHANT_INVALID_FEE_SCHEDULE",
  "MERCHANT_NOT_FOUND",
  "MERCHANT_FORBIDDEN",
  "MERCHANT_CONFLICT",
  "MERCHANT_SLUG_TAKEN",
  "MERCHANT_SKU_TAKEN",
  "MERCHANT_IDEMPOTENCY_CONFLICT",
  "MERCHANT_PRODUCT_NOT_FOUND",
  "MERCHANT_INVOICE_NOT_FOUND",
  "MERCHANT_INVOICE_NOT_PAYABLE",
  "MERCHANT_INVOICE_ALREADY_PAID",
  "MERCHANT_PAYER_NOT_FOUND",
  "MERCHANT_SELF_PAYMENT",
  "MERCHANT_CHECKOUT_SESSION_NOT_FOUND",
  "MERCHANT_WALLET_NOT_FOUND",
  "MERCHANT_CLEARING_NOT_FOUND",
  "MERCHANT_FEE_WALLET_NOT_FOUND",
  "MERCHANT_INSUFFICIENT_FUNDS",
  "MERCHANT_BELOW_PAYOUT_THRESHOLD",
  "MERCHANT_RISK_BLOCKED",
  "MERCHANT_RISK_CHALLENGE_REQUIRED",
  "MERCHANT_RISK_HOLD",
  "MERCHANT_PERSISTENCE_FAILED",
] as const;

export type MerchantErrorCode = (typeof MERCHANT_ERROR_CODES)[number];

export class MerchantError<TCode extends MerchantErrorCode = MerchantErrorCode> extends Error {
  readonly code: TCode;
  readonly meta?: Record<string, unknown>;

  constructor(
    code: TCode,
    message: string,
    options?: { cause?: unknown; meta?: Record<string, unknown> },
  ) {
    super(message);
    this.name = "MerchantError";
    this.code = code;
    if (options?.meta !== undefined) this.meta = options.meta;
    if (options?.cause !== undefined) this.cause = options.cause;
  }
}

export function isMerchantError(error: unknown): error is MerchantError {
  return error instanceof MerchantError;
}
