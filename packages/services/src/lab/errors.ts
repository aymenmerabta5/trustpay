// Leaf module: no `server-only` import so pure.ts can load it in bun tests.

export const LAB_ERROR_CODES = [
  "LAB_UNAUTHENTICATED",
  "LAB_FORBIDDEN",
  "LAB_INVALID_INPUT",
  "LAB_SCENARIO_NOT_FOUND",
  "LAB_RUN_NOT_FOUND",
  "LAB_NOT_LAB_USER",
  "LAB_WALLET_NOT_FOUND",
  "LAB_PERSISTENCE_FAILED",
] as const;
export type LabErrorCode = (typeof LAB_ERROR_CODES)[number];

export class LabError<TCode extends LabErrorCode = LabErrorCode> extends Error {
  readonly code: TCode;
  readonly meta?: Record<string, unknown>;

  constructor(
    code: TCode,
    message: string,
    options?: { cause?: unknown; meta?: Record<string, unknown> },
  ) {
    super(message);
    this.name = "LabError";
    this.code = code;
    if (options?.meta !== undefined) this.meta = options.meta;
    if (options?.cause !== undefined) this.cause = options.cause;
  }
}

export function isLabError(error: unknown): error is LabError {
  return error instanceof LabError;
}
