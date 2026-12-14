import "server-only";

export const INSIGHTS_ERROR_CODES = [
  "INSIGHTS_UNAUTHENTICATED",
  "INSIGHTS_FORBIDDEN",
  "INSIGHTS_INVALID_INPUT",
  "INSIGHTS_PERSISTENCE_FAILED",
] as const;

export type InsightsErrorCode = (typeof INSIGHTS_ERROR_CODES)[number];

export class InsightsError extends Error {
  readonly code: InsightsErrorCode;

  constructor(code: InsightsErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "InsightsError";
    this.code = code;
  }
}

export function isInsightsError(error: unknown): error is InsightsError {
  return error instanceof InsightsError;
}
