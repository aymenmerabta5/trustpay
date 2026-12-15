// Leaf module: no `server-only` import so pure.ts can load it in bun tests.

export const CHECKOUT_ERROR_CODES = [
  "CHECKOUT_LINK_NOT_FOUND",
  "CHECKOUT_LINK_EXPIRED",
  "CHECKOUT_LINK_INACTIVE",
  "CHECKOUT_LINK_CONSUMED",
  "CHECKOUT_LINK_SLUG_TAKEN",
  "CHECKOUT_SESSION_NOT_FOUND",
  "CHECKOUT_SESSION_EXPIRED",
  "CHECKOUT_SESSION_NOT_PAYABLE",
  "CHECKOUT_ALREADY_PAID",
  "CHECKOUT_NOT_CANCELLABLE",
  "CHECKOUT_MERCHANT_NOT_FOUND",
  "CHECKOUT_MERCHANT_INACTIVE",
  "CHECKOUT_FORBIDDEN",
  "CHECKOUT_INVALID_INPUT",
  "CHECKOUT_INVALID_AMOUNT",
  "CHECKOUT_INVALID_CURRENCY",
  "CHECKOUT_WALLET_NOT_FOUND",
  "CHECKOUT_INSUFFICIENT_FUNDS",
  "CHECKOUT_RISK_BLOCKED",
  "CHECKOUT_CHALLENGE_REQUIRED",
  "CHECKOUT_CHALLENGE_INVALID",
  "CHECKOUT_PAYMENT_HELD",
  "CHECKOUT_SELF_PAYMENT",
  "CHECKOUT_RECIPIENT_BLOCKED",
  "CHECKOUT_INVOICE_NOT_FOUND",
  "CHECKOUT_QR_INVALID",
  "CHECKOUT_QR_UNSUPPORTED_CURRENCY",
  "CHECKOUT_QR_MERCHANT_MISMATCH",
  "CHECKOUT_QR_CONFIRMATION_REQUIRED",
  "CHECKOUT_DAILY_LIMIT_EXCEEDED",
  "CHECKOUT_PERSISTENCE_FAILED",
] as const;

export type CheckoutErrorCode = (typeof CHECKOUT_ERROR_CODES)[number];

export class CheckoutError<TCode extends CheckoutErrorCode = CheckoutErrorCode> extends Error {
  readonly code: TCode;
  readonly meta?: Readonly<Record<string, unknown>>;

  constructor(
    code: TCode,
    message: string,
    options?: { cause?: unknown; meta?: Readonly<Record<string, unknown>> },
  ) {
    super(message);
    this.name = "CheckoutError";
    this.code = code;
    if (options?.cause !== undefined) this.cause = options.cause;
    if (options?.meta !== undefined) this.meta = options.meta;
  }
}

export function isCheckoutError(error: unknown): error is CheckoutError {
  return error instanceof CheckoutError;
}
