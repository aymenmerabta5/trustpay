// Leaf module: no `server-only` import so pure.ts can load it in bun tests.

export const DISPUTE_ERROR_CODES = [
  "DISPUTE_NOT_FOUND",
  "DISPUTE_FORBIDDEN",
  "DISPUTE_INVALID_INPUT",
  "DISPUTE_INVALID_AMOUNT",
  "DISPUTE_INVALID_TRANSITION",
  "DISPUTE_ALREADY_OPEN",
  "DISPUTE_PAYMENT_NOT_FOUND",
  "DISPUTE_PAYMENT_NOT_ELIGIBLE",
  "DISPUTE_RISK_BLOCKED",
  "DISPUTE_RESOLUTION_FAILED",
  "DISPUTE_PERSISTENCE_FAILED",
] as const;

export type DisputeErrorCode = (typeof DISPUTE_ERROR_CODES)[number];

export class DisputeError<TCode extends DisputeErrorCode = DisputeErrorCode> extends Error {
  readonly code: TCode;

  constructor(code: TCode, message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = "DisputeError";
    this.code = code;
    if (options?.cause !== undefined) this.cause = options.cause;
  }
}

export function isDisputeError(error: unknown): error is DisputeError {
  return error instanceof DisputeError;
}
