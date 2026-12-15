import { exponentForCurrency, parseMoney } from "@repo/kernel";

/** Simulated currencies with a seeded wallet per user. */
export const SIMULATED_CURRENCIES = ["DZD", "USD", "EUR", "MAD"] as const;
export type SimulatedCurrency = (typeof SIMULATED_CURRENCIES)[number];

/** Ledger transaction kinds the history filter offers. */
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

/** Compact money for chart axes and dense cards (e.g. $1.2K). */
export function formatCompactWalletAmount(
  amountMinor: number,
  currency: string,
  locale: string,
): string {
  const exponent = exponentForCurrency(currency);
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(amountMinor / 10 ** exponent);
}

export function formatWalletDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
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
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `wallet-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
