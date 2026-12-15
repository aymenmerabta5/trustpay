/**
 * Pure presentation helpers for the mobile lifecycle feature. Remote state
 * lives in queries.ts; form/workflow state in use-*.ts hooks.
 */

export interface RefundItem {
  id: string;
  transferId: string | null;
  checkoutSessionId: string | null;
  invoiceId: string | null;
  merchantId: string | null;
  requesterUserId: string;
  currency: string;
  amountMinor: number;
  feeReversalMinor: number;
  status: string;
  reason: string | null;
  ledgerTransactionId: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface RecurringRunItem {
  id: string | null;
  transferId: string | null;
  recurringId: string;
  scheduledFor: string;
  status: string;
  amountMinor: number;
  feeMinor: number;
  netMinor: number;
  ledgerTransactionId: string | null;
  reason: string | null;
  at: string;
}

export interface RecurringItem {
  id: string;
  payerUserId: string;
  merchantId: string;
  productId: string | null;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  interval: string;
  status: string;
  nextRunAt: string | null;
  lastRunAt: string | null;
  endAt: string | null;
  createdAt: string;
  runs?: RecurringRunItem[];
}

export const SUPPORTED_CURRENCIES = ["DZD", "USD", "EUR", "MAD"] as const;

export const RECURRING_INTERVALS = ["day", "week", "month", "year"] as const;
export type RecurringIntervalValue = (typeof RECURRING_INTERVALS)[number];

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

/** Typed view contracts consumed by focused components (pure types). */
export interface RecurringFormValues {
  merchantId: string;
  setMerchantId(value: string): void;
  amount: string;
  setAmount(value: string): void;
  currency: string;
  setCurrency(value: string): void;
  currencyOptions: readonly string[];
  interval: RecurringIntervalValue;
  setInterval(value: RecurringIntervalValue): void;
  intervalOptions: readonly RecurringIntervalValue[];
  formattedAmount: string | null;
}

export interface RecurringListView {
  items: RecurringItem[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh(): void;
  retry(): void;
  pause(recurringId: string): void;
  resume(recurringId: string): void;
  cancel(recurringId: string): void;
}

export interface RefundRequestView {
  open: boolean;
  setOpen(open: boolean): void;
  amount: string;
  setAmount(value: string): void;
  reason: string;
  setReason(value: string): void;
  pending: boolean;
  displayedError: string | null;
  submitted: boolean;
  submit(): void;
}

export interface RefundReviewsView {
  items: RefundItem[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  displayedError: string | null;
  pending: boolean;
  refresh(): void;
  retry(): void;
  approve(refundId: string): void;
  reject(refundId: string): void;
}
