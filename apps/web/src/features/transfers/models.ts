/**
 * Pure presentation helpers for the transfers feature. Remote state lives
 * in queries.ts; form/workflow state lives in use-*.ts hooks.
 */

export interface TransferItem {
  id: string;
  senderUserId: string;
  recipientUserId: string;
  recipientIdentifier: string | null;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  netMinor: number;
  status: string;
  note: string | null;
  idempotencyKey: string;
  ledgerTransactionId: string | null;
  riskDecision: string | null;
  createdAt: string;
  completedAt: string | null;
  challengeRequired?: boolean;
  holdId?: string | null;
}

export interface PaymentRequestItem {
  id: string;
  requesterUserId: string;
  payerUserId: string | null;
  payerIdentifier: string | null;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  note: string | null;
  status: string;
  expiresAt: string | null;
  paidTransferId: string | null;
  createdAt: string;
  token?: string;
}

export const SUPPORTED_CURRENCIES = ["DZD", "USD", "EUR", "MAD"] as const;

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
