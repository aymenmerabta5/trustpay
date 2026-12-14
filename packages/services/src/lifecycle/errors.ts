// Leaf module: no `server-only` import so pure.ts can load it in bun tests.

export const LIFECYCLE_ERROR_CODES = [
  "LIFECYCLE_NOT_FOUND",
  "LIFECYCLE_FORBIDDEN",
  "LIFECYCLE_INVALID_INPUT",
  "LIFECYCLE_INVALID_AMOUNT",
  "LIFECYCLE_INVALID_CURRENCY",
  "LIFECYCLE_INVALID_STATE",
  "REFUND_PAYMENT_NOT_FOUND",
  "REFUND_PAYMENT_NOT_ELIGIBLE",
  "REFUND_EXCEEDS_CAPTURED",
  "REFUND_DISPUTED",
  "REFUND_NOT_REVIEWABLE",
  "REFUND_RISK_BLOCKED",
  "REFUND_WALLET_NOT_FOUND",
  "REFUND_INSUFFICIENT_FUNDS",
  "RECURRING_MERCHANT_NOT_FOUND",
  "LIFECYCLE_PERSISTENCE_FAILED",
] as const;

export type LifecycleErrorCode = (typeof LIFECYCLE_ERROR_CODES)[number];

export class LifecycleError<TCode extends LifecycleErrorCode = LifecycleErrorCode> extends Error {
  readonly code: TCode;

  constructor(code: TCode, message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = "LifecycleError";
    this.code = code;
    if (options?.cause !== undefined) this.cause = options.cause;
  }
}

export function isLifecycleError(error: unknown): error is LifecycleError {
  return error instanceof LifecycleError;
}
