/**
 * Static sample data for the sign-in/sign-up ledger illustration.
 * It mirrors the marketing wallet preview and is never read from the API.
 */
export type AuthLedgerCurrency = "DZD" | "USD" | "EUR" | "MAD";
export type AuthLedgerDirection = "in" | "out";
export type AuthLedgerEntryId = "received" | "merchantPayment" | "transfer";
export type AuthLedgerStatus = "completed" | "pending";

export interface AuthLedgerBalance {
  currency: AuthLedgerCurrency;
  value: number;
}

export interface AuthLedgerEntry {
  id: AuthLedgerEntryId;
  value: number;
  direction: AuthLedgerDirection;
  status: AuthLedgerStatus;
}

export const authLedgerBalances: readonly AuthLedgerBalance[] = [
  { currency: "DZD", value: 4280.65 },
  { currency: "EUR", value: 1940.2 },
  { currency: "MAD", value: 2150 },
];

export const authLedgerEntries: readonly AuthLedgerEntry[] = [
  { id: "received", value: 45, direction: "in", status: "completed" },
  { id: "merchantPayment", value: 18.25, direction: "out", status: "completed" },
  { id: "transfer", value: 120, direction: "out", status: "pending" },
];

/** Formats simulated ledger amounts for the active locale. */
export function formatAuthLedgerAmount(
  value: number,
  currency: AuthLedgerCurrency,
  locale: string,
): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}
