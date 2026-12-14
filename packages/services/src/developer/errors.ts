// Leaf module: no `server-only` import so pure helpers (and their bun
// tests) can load it without a React Server environment.

export const DEVELOPER_ERROR_CODES = [
  "DEVELOPER_UNAUTHENTICATED",
  "DEVELOPER_FORBIDDEN",
  "DEVELOPER_NOT_FOUND",
  "DEVELOPER_INVALID_INPUT",
  "DEVELOPER_CONFLICT",
  "DEVELOPER_PERSISTENCE_FAILED",
] as const;
export type DeveloperErrorCode = (typeof DEVELOPER_ERROR_CODES)[number];

export class DeveloperError<TCode extends DeveloperErrorCode = DeveloperErrorCode> extends Error {
  readonly code: TCode;

  constructor(code: TCode, message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = "DeveloperError";
    this.code = code;
    if (options?.cause !== undefined) this.cause = options.cause;
  }
}

export function isDeveloperError(error: unknown): error is DeveloperError {
  return error instanceof DeveloperError;
}
