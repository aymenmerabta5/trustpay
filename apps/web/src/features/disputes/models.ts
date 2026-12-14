/**
 * Pure presentation helpers for the disputes feature. Remote state lives
 * in queries.ts; form/workflow state lives in use-*.ts hooks.
 */

export interface DisputeItem {
  id: string;
  transferId: string | null;
  checkoutSessionId: string | null;
  invoiceId: string | null;
  merchantId: string | null;
  openedByUserId: string;
  againstUserId: string | null;
  currency: string;
  amountMinor: number;
  reasonCode: string;
  status: string;
  resolution: string | null;
  resolutionNote: string | null;
  dueAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface DisputeEventItem {
  id: string;
  disputeId: string;
  actorUserId: string | null;
  actorKind: string;
  eventType: string;
  body: string;
  evidenceUrl: string | null;
  createdAt: string;
}

/** Minimal completed-payment shape used by the open-dispute picker. */
export interface CompletedPaymentItem {
  id: string;
  currency: string;
  amountMinor: number;
  createdAt: string;
  completedAt: string | null;
  note: string | null;
}

export const DISPUTE_REASON_CODES = [
  "product_not_received",
  "not_as_described",
  "fraud",
  "duplicate",
  "credit_not_processed",
  "other",
] as const;

export const DISPUTE_RESOLUTION_CODES = ["resolved_buyer", "resolved_seller", "split"] as const;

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

export function isDisputeOpen(status: string): boolean {
  return status === "open" || status === "under_review";
}
