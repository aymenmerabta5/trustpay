/** Pure helpers for the auth email-link callback and password-recovery params. */

export type EmailFlowKind = "magic-link" | "verify-email";

/** How long a requested email link may take to come back through the app. */
export const EMAIL_PENDING_TTL_MS = 15 * 60 * 1000;

export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export interface EmailCallbackParams {
  /** Raw `Set-Cookie` header forwarded by the Expo server plugin. */
  cookie: string | null;
  /** Server-reported failure from the verification redirect. */
  linkError: string | null;
}

export function parseEmailCallbackParams(params: {
  cookie?: string | string[];
  error?: string | string[];
}): EmailCallbackParams {
  return {
    cookie: firstParam(params.cookie) ?? null,
    linkError: firstParam(params.error) ?? null,
  };
}

/** Value stored when this device asks for an email link. */
export function pendingEmailRequestValue(kind: EmailFlowKind, now: number): string {
  return `${kind}:${now}`;
}

/** A callback cookie is only trusted for a recent request started on this device. */
export function isPendingEmailRequest(
  stored: string | null,
  kind: EmailFlowKind,
  now: number,
): boolean {
  if (!stored) return false;
  const separator = stored.lastIndexOf(":");
  if (separator <= 0) return false;
  const pendingKind = stored.slice(0, separator);
  const requestedAt = Number(stored.slice(separator + 1));
  return (
    pendingKind === kind &&
    Number.isFinite(requestedAt) &&
    requestedAt <= now &&
    now - requestedAt < EMAIL_PENDING_TTL_MS
  );
}
