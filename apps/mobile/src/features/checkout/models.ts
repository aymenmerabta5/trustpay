/**
 * Pure presentation helpers for the mobile checkout feature. Remote state
 * lives in queries.ts; form/workflow state in use-*.ts hooks.
 */

export interface PaymentLinkItem {
  id: string;
  merchantId: string;
  slug: string;
  title: string;
  description: string | null;
  currency: string;
  amountMinor: number | null;
  status: string;
  successUrl: string | null;
  cancelUrl: string | null;
  expiresAt: string | null;
  createdAt: string;
  token?: string;
  oneTime?: boolean;
  merchantSlug?: string | null;
  merchantName?: string | null;
}

/** Customer-safe QR verification snapshot returned by the checkout API. */
export interface QrVerificationItem {
  merchantName: string | null;
  merchantTrusted: boolean;
  isDynamic: boolean;
  boundAmountDzd: number | null;
  currency: string | null;
  hardRejects: string[];
  warnings: string[];
  reasonCodes: string[];
}

export interface VerifyCheckoutQrItem {
  ok: boolean;
  merchantName: string | null;
  merchantTrusted: boolean;
  amountMinor: number;
  currency: string;
  isDynamic: boolean;
  boundAmountDzd: number | null;
  warnings: string[];
  hardRejects: string[];
  reasonCodes: string[];
}

export interface CheckoutSessionItem {
  id: string;
  paymentLinkId: string | null;
  merchantId: string;
  merchantSlug: string | null;
  payerUserId: string | null;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  netMinor: number;
  status: string;
  expiresAt: string;
  paidAt: string | null;
  createdAt: string;
  ledgerTransactionId?: string | null;
  transferId?: string | null;
  invoiceId?: string | null;
  guestEmail?: string | null;
  riskDecision?: string | null;
  holdId?: string | null;
  challengeRequired?: boolean;
  qrVerification?: QrVerificationItem | null;
}

export interface InvoiceItem {
  id: string;
  merchantId: string;
  payerUserId: string | null;
  payerEmail: string | null;
  number: string;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  netMinor: number;
  taxMinor: number;
  status: string;
  dueAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

export const SUPPORTED_CURRENCIES = ["DZD", "USD", "EUR", "MAD"] as const;

const CURRENCY_EXPONENTS: Record<string, number> = { USD: 2, EUR: 2, MAD: 2 };

export function exponentForCurrency(currency: string): number {
  return CURRENCY_EXPONENTS[currency.trim().toUpperCase()] ?? 2;
}

export function parseAmountToMinor(value: string, currency: string): number | null {
  const trimmed = value.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const exponent = exponentForCurrency(currency);
  const [whole = "0", fraction = ""] = trimmed.split(".");
  if (fraction.length > exponent) return null;
  const minor =
    Number.parseInt(whole, 10) * 10 ** exponent +
    (fraction ? Number.parseInt(fraction.padEnd(exponent, "0"), 10) : 0);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

export function formatMinor(amountMinor: number, currency: string, locale?: string): string {
  const exponent = exponentForCurrency(currency);
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amountMinor / 10 ** exponent);
}

export function formatCheckoutDate(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

/** Buyer-facing payment URL. `origin` is omitted when the app has no web base. */
export function payUrlForToken(token: string, origin?: string): string {
  const base = origin?.replace(/\/$/, "") ?? "";
  return `${base}/pay/${token}`;
}

/** Validates an API base URL without trusting credentials or non-HTTP schemes. */
export function normalizeApiBaseUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

/** Loose pre-flight email check; the server remains authoritative. */
export function isValidGuestEmail(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) && trimmed.length <= 255;
}

export function machineErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const data = (error as { data?: unknown }).data;
  if (typeof data !== "object" || data === null) return null;
  const code = (data as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

const QR_WARNING_KEYS: Record<string, string> = {
  gallery_scan: "galleryScan",
  merchant_name_mismatch: "merchantNameMismatch",
  static_code: "staticCode",
};

/** i18n key (under checkout.qr.warnings) for a QR validator warning code. */
export function qrWarningKey(code: string): string {
  return QR_WARNING_KEYS[code] ?? "generic";
}

/** i18n key (under checkout.errors) for a QR validator hard-reject code. */
export function qrRejectErrorKey(code: string): string {
  if (code === "merchant_name_mismatch") return "qrConfirmationRequired";
  if (["unknown_merchant", "suspended_merchant", "merchant_mismatch"].includes(code)) {
    return "qrMerchantMismatch";
  }
  if (code === "unsupported_currency") return "qrUnsupportedCurrency";
  return "qrInvalid";
}

/** Checkout machine error code -> `checkout.errors.*` message key. */
export const CHECKOUT_ERROR_KEYS: Readonly<Record<string, string>> = {
  CHECKOUT_INSUFFICIENT_FUNDS: "insufficientFunds",
  CHECKOUT_RISK_BLOCKED: "riskBlocked",
  CHECKOUT_PAYMENT_HELD: "paymentHeld",
  CHECKOUT_ALREADY_PAID: "alreadyPaid",
  CHECKOUT_SESSION_EXPIRED: "sessionExpired",
  CHECKOUT_LINK_EXPIRED: "sessionExpired",
  CHECKOUT_LINK_INACTIVE: "linkClosed",
  CHECKOUT_LINK_CONSUMED: "linkClosed",
  CHECKOUT_SELF_PAYMENT: "selfPayment",
  CHECKOUT_INVALID_AMOUNT: "invalidAmount",
  CHECKOUT_QR_INVALID: "qrInvalid",
  CHECKOUT_QR_UNSUPPORTED_CURRENCY: "qrUnsupportedCurrency",
  CHECKOUT_QR_MERCHANT_MISMATCH: "qrMerchantMismatch",
  CHECKOUT_QR_CONFIRMATION_REQUIRED: "qrConfirmationRequired",
  SAFETY_DAILY_LIMIT_EXCEEDED: "dailyLimitExceeded",
  UNAUTHORIZED: "accountRequired",
};

export function newIdempotencyKey(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`.slice(0, 128);
}

const TOKEN_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._~-]*$/;

/** Extracts a checkout token from a bare token, path, or pasted URL/QR payload. */
export function parseCheckoutToken(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let value = raw.trim();
  if (!value || value.includes("..") || value.includes("\\")) return null;
  if (value.includes("/")) {
    try {
      const parsed = new URL(
        value.includes("://")
          ? value
          : `https://placeholder${value.startsWith("/") ? "" : "/"}${value}`,
      );
      value = parsed.pathname.split("/").filter(Boolean).at(-1) ?? "";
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

export function isLinkExpired(link: PaymentLinkItem, at: Date = new Date()): boolean {
  return link.expiresAt !== null && new Date(link.expiresAt).getTime() <= at.getTime();
}

/** Expo Router can deliver a repeated dynamic segment as an array; take the head. */
export function routeParamValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}
