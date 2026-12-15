// Leaf module: no `server-only` import so pure.ts can load it in bun tests.

export const TRANSFER_ERROR_CODES = [
  "TRANSFER_RECIPIENT_NOT_FOUND",
  "TRANSFER_SELF_TRANSFER",
  "TRANSFER_SELF_REQUEST",
  "TRANSFER_RECIPIENT_BLOCKED",
  "TRANSFER_WALLET_NOT_FOUND",
  "TRANSFER_INSUFFICIENT_FUNDS",
  "TRANSFER_INVALID_AMOUNT",
  "TRANSFER_INVALID_CURRENCY",
  "TRANSFER_INVALID_INPUT",
  "TRANSFER_FX_PAIR_UNSUPPORTED",
  "TRANSFER_NOT_FOUND",
  "TRANSFER_FORBIDDEN",
  "TRANSFER_NOT_CANCELLABLE",
  "TRANSFER_NOT_CONFIRMABLE",
  "TRANSFER_RISK_BLOCKED",
  "TRANSFER_CHALLENGE_REQUIRED",
  "TRANSFER_PAYMENT_HELD",
  "TRANSFER_DAILY_LIMIT_EXCEEDED",
  "TRANSFER_REQUEST_NOT_FOUND",
  "TRANSFER_REQUEST_EXPIRED",
  "TRANSFER_REQUEST_NOT_PAYABLE",
  "TRANSFER_REQUEST_ALREADY_PAID",
  "TRANSFER_PERSISTENCE_FAILED",
] as const;

export type TransferErrorCode = (typeof TRANSFER_ERROR_CODES)[number];

export class TransferError<TCode extends TransferErrorCode = TransferErrorCode> extends Error {
  readonly code: TCode;

  constructor(code: TCode, message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = "TransferError";
    this.code = code;
    if (options?.cause !== undefined) this.cause = options.cause;
  }
}

export function isTransferError(error: unknown): error is TransferError {
  return error instanceof TransferError;
}
