// Typed errors for the TrustPay safety capability.

export const SAFETY_ERROR_CODES = [
  "SAFETY_UNAUTHENTICATED",
  "SAFETY_FORBIDDEN",
  "SAFETY_INVALID_INPUT",
  "SAFETY_DAILY_LIMIT_EXCEEDED",
  "SAFETY_ACCOUNT_FROZEN",
  "SAFETY_MERCHANT_NOT_FOUND",
  "SAFETY_RECEIPT_NOT_FOUND",
  "SAFETY_ANALYST_CASE_NOT_FOUND",
  "SAFETY_PERSISTENCE_FAILED",
] as const;

export type SafetyErrorCode = (typeof SAFETY_ERROR_CODES)[number];

export class SafetyError extends Error {
  readonly code: SafetyErrorCode;
  readonly meta?: Record<string, unknown>;

  constructor(
    code: SafetyErrorCode,
    message: string,
    options: { meta?: Record<string, unknown>; cause?: unknown } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "SafetyError";
    this.code = code;
    if (options.meta !== undefined) this.meta = options.meta;
  }
}

export function isSafetyError(error: unknown): error is SafetyError {
  return error instanceof SafetyError;
}
