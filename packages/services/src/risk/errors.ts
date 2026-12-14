// Leaf module: no `server-only` import (same pattern as ledger/errors.ts).

export const RISK_ERROR_CODES = [
  "RISK_UNAUTHENTICATED",
  "RISK_FORBIDDEN",
  "RISK_INVALID_INPUT",
  "RISK_RULE_NOT_FOUND",
  "RISK_EVENT_NOT_FOUND",
  "RISK_CHALLENGE_NOT_FOUND",
  "RISK_CHALLENGE_EXPIRED",
  "RISK_CHALLENGE_CONSUMED",
  "RISK_CHALLENGE_LOCKED",
  "RISK_OTP_INVALID",
  "RISK_BLOCKED",
  "RISK_CONFLICT",
  "RISK_ACCOUNT_NOT_FOUND",
  "RISK_QUEUE_NOT_FOUND",
  "RISK_QUEUE_CONFLICT",
  "RISK_PERSISTENCE_FAILED",
] as const;

export type RiskErrorCode = (typeof RISK_ERROR_CODES)[number];

export class RiskError<TCode extends RiskErrorCode = RiskErrorCode> extends Error {
  readonly code: TCode;
  readonly meta?: Record<string, unknown>;

  constructor(
    code: TCode,
    message: string,
    options?: { cause?: unknown; meta?: Record<string, unknown> },
  ) {
    super(message);
    this.name = "RiskError";
    this.code = code;
    if (options?.cause !== undefined) this.cause = options.cause;
    if (options?.meta !== undefined) this.meta = options.meta;
  }
}

export function isRiskError(error: unknown): error is RiskError {
  return error instanceof RiskError;
}
