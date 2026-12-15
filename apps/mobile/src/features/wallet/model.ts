import { exponentForCurrency, parseMoney } from "@repo/kernel";

export const SIMULATED_CURRENCIES = ["DZD", "USD", "EUR", "MAD"] as const;
export type SimulatedCurrency = (typeof SIMULATED_CURRENCIES)[number];

export const HISTORY_KINDS = [
  "topup",
  "withdrawal",
  "transfer",
  "checkout",
  "refund",
  "escrow_capture",
  "payout",
] as const;

export function formatWalletAmount(amountMinor: number, currency: string, locale: string): string {
  const exponent = exponentForCurrency(currency);
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(
    amountMinor / 10 ** exponent,
  );
}

export function formatWalletDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

/** Translation key for a ledger kind, or the raw kind when it is unknown. */
export function historyKindLabelKey(kind: string): string {
  return (HISTORY_KINDS as readonly string[]).includes(kind) ? `kinds.${kind}` : kind;
}

/**
 * Keeps the date filter fields to a `YYYY-MM-DD` shape while typing on a
 * numeric keypad: digits only, dashes inserted after the year and month.
 */
export function normalizeDateInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  const year = digits.slice(0, 4);
  const month = digits.slice(4, 6);
  const day = digits.slice(6, 8);
  return [year, month, day].filter((part) => part.length > 0).join("-");
}

/**
 * Converts a `YYYY-MM-DD` filter input into the ISO datetime bound expected by
 * the history API. Returns undefined for incomplete or impossible dates so a
 * partially typed date never reaches the query.
 */
export function dateFilterToIso(value: string, bound: "start" | "end"): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return undefined;
  const year = Number.parseInt(match[1]!, 10);
  const month = Number.parseInt(match[2]!, 10);
  const day = Number.parseInt(match[3]!, 10);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return undefined;
  }
  if (bound === "start") date.setHours(0, 0, 0, 0);
  else date.setHours(23, 59, 59, 999);
  return date.toISOString();
}

/** Parses a user-typed decimal amount into integer minor units, or null. */
export function parseWalletAmountMinor(text: string, currency: string): number | null {
  try {
    const money = parseMoney(text.trim().replace(",", "."), currency);
    return money.amountMinor > 0 ? money.amountMinor : null;
  } catch {
    return null;
  }
}

export function newIdempotencyKey(): string {
  const cryptoObject = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoObject?.randomUUID) return cryptoObject.randomUUID();
  return `wallet-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export const WALLET_ERROR_KEYS: Readonly<Record<string, string>> = {
  WALLET_INSUFFICIENT_FUNDS: "errors.insufficientFunds",
  WALLET_BANK_ACCOUNT_REQUIRED: "errors.bankAccountRequired",
  WALLET_BANK_ACCOUNT_NOT_FOUND: "errors.bankAccountNotFound",
  WALLET_BANK_CURRENCY_MISMATCH: "errors.bankCurrencyMismatch",
  WALLET_RISK_BLOCKED: "errors.riskBlocked",
  WALLET_RISK_CHALLENGE_REQUIRED: "errors.riskBlocked",
  WALLET_RISK_HOLD: "errors.riskBlocked",
  WALLET_UNAUTHENTICATED: "errors.unauthorized",
  WALLET_IDEMPOTENCY_CONFLICT: "errors.conflict",
};

export function walletErrorKey(code: string): string | undefined {
  return WALLET_ERROR_KEYS[code];
}
