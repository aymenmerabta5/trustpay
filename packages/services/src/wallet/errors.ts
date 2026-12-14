import "server-only";

export const WALLET_ERROR_CODES = [
  "WALLET_UNAUTHENTICATED",
  "WALLET_INVALID_INPUT",
  "WALLET_INVALID_AMOUNT",
  "WALLET_NOT_FOUND",
  "WALLET_TRANSACTION_NOT_FOUND",
  "WALLET_BANK_ACCOUNT_NOT_FOUND",
  "WALLET_BANK_ACCOUNT_REQUIRED",
  "WALLET_BANK_CURRENCY_MISMATCH",
  "WALLET_INSUFFICIENT_FUNDS",
  "WALLET_IDEMPOTENCY_CONFLICT",
  "WALLET_RISK_BLOCKED",
  "WALLET_RISK_CHALLENGE_REQUIRED",
  "WALLET_RISK_HOLD",
  "WALLET_CLEARING_NOT_FOUND",
  "WALLET_PERSISTENCE_FAILED",
] as const;
export type WalletErrorCode = (typeof WALLET_ERROR_CODES)[number];

export class WalletError<TCode extends WalletErrorCode = WalletErrorCode> extends Error {
  readonly code: TCode;
  readonly meta?: Record<string, unknown>;

  constructor(
    code: TCode,
    message: string,
    options?: { cause?: unknown; meta?: Record<string, unknown> },
  ) {
    super(message);
    this.name = "WalletError";
    this.code = code;
    if (options?.meta !== undefined) this.meta = options.meta;
    if (options?.cause !== undefined) this.cause = options.cause;
  }
}

export function isWalletError(error: unknown): error is WalletError {
  return error instanceof WalletError;
}
