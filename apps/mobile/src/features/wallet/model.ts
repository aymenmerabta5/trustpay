export const SIMULATED_CURRENCIES = ["USD", "EUR", "MAD"] as const;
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

function exponentFor(currency: string): number {
  try {
    return (
      new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

export function formatWalletAmount(amountMinor: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(
    amountMinor / 10 ** exponentFor(currency),
  );
}

export function formatWalletDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

export function parseWalletAmountMinor(text: string, currency: string): number | null {
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(text.trim());
  if (!match) return null;
  const exponent = exponentFor(currency);
  const fraction = match[2] ?? "";
  if (fraction.length > exponent) return null;
  const minor =
    Number.parseInt(match[1]!, 10) * 10 ** exponent +
    (fraction ? Number.parseInt(fraction.padEnd(exponent, "0"), 10) : 0);
  return minor > 0 && Number.isSafeInteger(minor) ? minor : null;
}

export function newIdempotencyKey(): string {
  const cryptoObject = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoObject?.randomUUID) return cryptoObject.randomUUID();
  return `wallet-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
