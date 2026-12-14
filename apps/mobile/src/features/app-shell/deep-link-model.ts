/**
 * Pure parsing for TrustPay deep links (Wave 1, A12 shells).
 *
 * Handles `trustpay://pay/<token>` and `trustpay://request/<token>` — expo-router
 * maps those URLs onto `app/pay/[token].tsx` and `app/request/[token].tsx`
 * (scheme `trustpay` already declared in `app.json`), so this module only
 * validates the token segment the route received. No network access: in
 * Wave 2 the owning slices (A05 checkout, A04 requests) replace the shell
 * screens and fetch by this token through their feature hooks.
 */

export type TrustpayDeepLinkKind = "pay" | "request";

const TOKEN_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._~-]*$/;
export const TRUSTPAY_TOKEN_MAX_LENGTH = 200;

/**
 * Normalise a route param into a deep-link token, or `null` when the link
 * carries no usable code (missing, repeated param array head is taken only
 * when it is a string, whitespace/slashes/internal separators, over-long).
 */
export function parseTrustpayToken(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const token = value.trim();
  if (token.length === 0 || token.length > TRUSTPAY_TOKEN_MAX_LENGTH) return null;
  if (!TOKEN_PATTERN.test(token)) return null;
  return token;
}

export function deepLinkHref(kind: TrustpayDeepLinkKind, token: string): string {
  return `/${kind}/${token}`;
}
