import { CheckoutError } from "./errors";

/**
 * Pure checkout policy: merchant fees, link slugs/tokens, token parsing.
 * No `server-only`/DB imports so this is directly `bun test`-able.
 *
 * Fee model (LEDGER.md): `fee = ceil(amount * feeBps / 10000) + feeFixed`.
 * Defaults come from the frozen `merchants` columns (290 bps + 30). The
 * fee is capped at `amount - 1` so a tiny checkout never has a negative
 * merchant net; the cap only binds when the fixed fee would consume the
 * whole amount.
 *
 * One-time vs reusable links: the frozen `payment_links` schema has no
 * mode column, so the mode is encoded as a slug suffix (`-once` /
 * `-reusable`). The slug doubles as the shareable token carried by
 * `/pay/[token]` and QR codes (same pattern as A04 request ids), and a
 * consumed one-time link is deactivated after its first completion.
 */
export const CHECKOUT_DEFAULT_FEE_BPS = 290;
export const CHECKOUT_DEFAULT_FEE_FIXED_MINOR = 30;
export const CHECKOUT_DEFAULT_SESSION_EXPIRY_MINUTES = 30;

const ONCE_SUFFIX = "-once";
const REUSABLE_SUFFIX = "-reusable";
const MAX_SLUG_LENGTH = 64;
const TOKEN_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._~-]*$/;

export function normalizeCurrencyCode(currency: string): string {
  const normalized = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) {
    throw new CheckoutError("CHECKOUT_INVALID_CURRENCY", "Currency code is invalid");
  }
  return normalized;
}

export function assertPositiveAmountMinor(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new CheckoutError(
      "CHECKOUT_INVALID_AMOUNT",
      "Amount must be a positive integer number of minor units",
    );
  }
}

export interface CheckoutFeeQuote {
  feeMinor: number;
  netMinor: number;
}

export function computeCheckoutFee(input: {
  amountMinor: number;
  feeBps?: number | null;
  feeFixedMinor?: number | null;
}): CheckoutFeeQuote {
  assertPositiveAmountMinor(input.amountMinor);
  const feeBps = input.feeBps ?? CHECKOUT_DEFAULT_FEE_BPS;
  const feeFixedMinor = input.feeFixedMinor ?? CHECKOUT_DEFAULT_FEE_FIXED_MINOR;
  if (!Number.isSafeInteger(feeBps) || feeBps < 0 || feeBps > 10_000) {
    throw new CheckoutError("CHECKOUT_INVALID_INPUT", "Merchant fee bps is invalid");
  }
  if (!Number.isSafeInteger(feeFixedMinor) || feeFixedMinor < 0) {
    throw new CheckoutError("CHECKOUT_INVALID_INPUT", "Merchant fixed fee is invalid");
  }
  const bpsFee = Math.ceil((input.amountMinor * feeBps) / 10_000);
  const computed = bpsFee + feeFixedMinor;
  const feeMinor = Math.min(computed, Math.max(0, input.amountMinor - 1));
  return { feeMinor, netMinor: input.amountMinor - feeMinor };
}

/** Lower-cases and hyphenates a slug base; rejects unusable values. */
export function normalizeSlugBase(raw: string): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length < 3) {
    throw new CheckoutError("CHECKOUT_INVALID_INPUT", "Payment link slug is too short");
  }
  return slug;
}

function stripModeSuffix(slug: string): string {
  if (slug.endsWith(ONCE_SUFFIX)) return slug.slice(0, -ONCE_SUFFIX.length);
  if (slug.endsWith(REUSABLE_SUFFIX)) return slug.slice(0, -REUSABLE_SUFFIX.length);
  return slug;
}

/** Stored slug carrying the one-time/reusable mode suffix. */
export function encodeLinkSlug(rawBase: string, oneTime: boolean): string {
  const suffix = oneTime ? ONCE_SUFFIX : REUSABLE_SUFFIX;
  const base = stripModeSuffix(normalizeSlugBase(rawBase)).slice(
    0,
    Math.max(3, MAX_SLUG_LENGTH - suffix.length),
  );
  return `${base}${suffix}`;
}

/** Mode encoded in a stored slug; legacy slugs without a suffix are reusable. */
export function parseLinkSlugMode(slug: string): { oneTime: boolean } {
  return { oneTime: slug.toLowerCase().endsWith(ONCE_SUFFIX) };
}

export function isUuidLike(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
}

/**
 * Extracts a checkout token from a bare token, a `/pay/<token>` path, or a
 * pasted full URL (`https://…/pay/<token>` / `trustpay://pay/<token>`).
 * Returns `null` for anything unusable (tampered/garbage input).
 */
export function parseCheckoutToken(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let value = raw.trim();
  if (!value) return null;
  if (value.includes("..") || value.includes("\\")) return null;
  if (value.includes("/")) {
    try {
      const parsed = new URL(
        value.includes("://")
          ? value
          : `https://placeholder${value.startsWith("/") ? "" : "/"}${value}`,
      );
      const segments = parsed.pathname.split("/").filter(Boolean);
      value = segments.at(-1) ?? "";
    } catch {
      value = value.split("/").at(-1) ?? "";
    }
  }
  value = value.split(/[?#]/)[0] ?? "";
  try {
    value = decodeURIComponent(value);
  } catch {
    return null;
  }
  if (!value || value.length > 200 || !TOKEN_PATTERN.test(value)) return null;
  return value;
}

export function invoiceNumberForSession(sessionId: string, merchantSlug: string): string {
  const slugPart = merchantSlug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  const suffix = sessionId.replace(/-/g, "").slice(0, 8).toUpperCase();
  return `INV-${slugPart || "merchant"}-${suffix}`;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeGuestEmail(raw: string | undefined | null): string | null {
  if (raw === undefined || raw === null) return null;
  const email = raw.trim().toLowerCase();
  if (!email) return null;
  if (email.length > 255 || !EMAIL_PATTERN.test(email)) {
    throw new CheckoutError("CHECKOUT_INVALID_INPUT", "Guest payer email is invalid");
  }
  return email;
}

/** Payment gate after combining the rules engine and the QR fraud detector. */
export type CheckoutGateDecision = "allow" | "review" | "challenge" | "hold" | "block";

const GATE_SEVERITY: Record<CheckoutGateDecision, number> = {
  allow: 0,
  review: 1,
  challenge: 2,
  hold: 3,
  block: 4,
};

/**
 * Combine the risk rules decision with the fraud detector's action.
 *
 * The detector's external output is approve/review/block; internally a
 * review can be a challenge (OTP) or a hold (settlement). A fraud review with
 * no explicit step-up still gets a challenge: a customer payment must never
 * proceed silently while the detector wants a human decision. The most severe
 * intent wins, so a rules block is never lowered by a detector approval.
 */
export function combineCheckoutGate(input: {
  risk: "allow" | "challenge" | "hold" | "block";
  fraudAction?: "approve" | "review" | "challenge" | "hold" | "block" | null;
  fraudDecision?: "approve" | "review" | "block" | null;
}): CheckoutGateDecision {
  const fromRisk: CheckoutGateDecision =
    input.risk === "block"
      ? "block"
      : input.risk === "hold"
        ? "hold"
        : input.risk === "challenge"
          ? "challenge"
          : "allow";
  const fraud = input.fraudAction;
  const fromFraud: CheckoutGateDecision =
    fraud === "block" || input.fraudDecision === "block"
      ? "block"
      : fraud === "hold"
        ? "hold"
        : fraud === "challenge" || fraud === "review" || input.fraudDecision === "review"
          ? "challenge"
          : "allow";
  return GATE_SEVERITY[fromFraud] > GATE_SEVERITY[fromRisk] ? fromFraud : fromRisk;
}
