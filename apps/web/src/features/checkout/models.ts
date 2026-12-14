/**
 * Pure presentation helpers for the checkout feature. Remote state lives
 * in queries.ts; form/workflow state lives in use-*.ts hooks.
 */
import type { InvoiceData } from "@repo/pdf";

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

export const SUPPORTED_CURRENCIES = ["USD", "EUR", "MAD"] as const;

const CURRENCY_EXPONENTS: Record<string, number> = { USD: 2, EUR: 2, MAD: 2 };

export function exponentForCurrency(currency: string): number {
  return CURRENCY_EXPONENTS[currency.trim().toUpperCase()] ?? 2;
}

/** Parses a major-unit amount string ("50.00") into integer minor units. */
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

/** Extracts the machine error code from an oRPC client error, if present. */
export function machineErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const data = (error as { data?: unknown }).data;
  if (typeof data !== "object" || data === null) return null;
  const code = (data as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

export function newIdempotencyKey(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`.slice(0, 128);
}

const TOKEN_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._~-]*$/;

/** Extracts a checkout token from a bare token, path, or pasted URL. */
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

export function payUrlForToken(token: string, origin?: string): string {
  const base = origin?.replace(/\/$/, "") ?? "";
  return `${base}/pay/${token}`;
}

/** Builds the A11 invoice PDF template payload from an invoice DTO. */
export function buildInvoicePdfData(invoice: InvoiceItem, merchantLabel: string): InvoiceData {
  const exponent = exponentForCurrency(invoice.currency);
  const grossMajor = invoice.amountMinor / 10 ** exponent;
  return {
    invoiceNumber: invoice.number,
    issuedAt: new Date(invoice.paidAt ?? invoice.createdAt),
    dueDate: invoice.dueAt ? new Date(invoice.dueAt) : null,
    from: { name: merchantLabel },
    to: {
      name: invoice.payerEmail ?? invoice.payerUserId ?? "TrustPay buyer",
      email: invoice.payerEmail ?? undefined,
    },
    items: [
      {
        description: `TrustPay checkout ${invoice.number}`,
        quantity: 1,
        unitPrice: grossMajor,
      },
    ],
    currency: invoice.currency,
    notes: `Simulated purchase invoice. Fee ${invoice.feeMinor} ${invoice.currency} minor units; merchant net ${invoice.netMinor}.`,
  };
}

export function isLinkExpired(link: PaymentLinkItem, at: Date = new Date()): boolean {
  return link.expiresAt !== null && new Date(link.expiresAt).getTime() <= at.getTime();
}
