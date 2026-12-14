// Leaf module: no `server-only` import so pure.ts (and its bun tests)
// can load it without a React Server environment.

export const LEDGER_ERROR_CODES = [
  "LEDGER_UNBALANCED",
  "LEDGER_INVALID_ENTRY",
  "LEDGER_INVALID_AMOUNT",
  "LEDGER_IDEMPOTENCY_KEY_REQUIRED",
  "LEDGER_WALLET_NOT_FOUND",
  "LEDGER_WALLET_INACTIVE",
  "LEDGER_WALLET_CURRENCY_MISMATCH",
  "LEDGER_INSUFFICIENT_FUNDS",
  "LEDGER_HOLD_NOT_FOUND",
  "LEDGER_HOLD_NOT_ACTIVE",
  "LEDGER_PERSISTENCE_FAILED",
] as const;

export type LedgerErrorCode = (typeof LEDGER_ERROR_CODES)[number];

export class LedgerError<TCode extends LedgerErrorCode = LedgerErrorCode> extends Error {
  readonly code: TCode;

  constructor(code: TCode, message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = "LedgerError";
    this.code = code;
    if (options?.cause !== undefined) this.cause = options.cause;
  }
}

export function isLedgerError(error: unknown): error is LedgerError {
  return error instanceof LedgerError;
}
