import { exponentForCurrency } from "@repo/kernel";
import type { RecurringItem } from "@/features/lifecycle/models";
import type { HistoryEntry } from "@/features/wallet/queries";

const ENTRY_KIND_KEYS = {
  topup: "home.recent.kinds.topup",
  withdrawal: "home.recent.kinds.withdrawal",
  transfer: "home.recent.kinds.transfer",
  checkout: "home.recent.kinds.checkout",
  refund: "home.recent.kinds.refund",
  escrow_capture: "home.recent.kinds.escrow_capture",
  payout: "home.recent.kinds.payout",
  adjustment: "home.recent.kinds.adjustment",
} as const;

/** Translation key for a ledger kind, when the feature catalog defines one. */
export function entryKindKey(kind: string): string | null {
  return ENTRY_KIND_KEYS[kind as keyof typeof ENTRY_KIND_KEYS] ?? null;
}

export function prettyKind(kind: string): string {
  return kind
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** Amount without a currency symbol, for the large ticket and its stub. */
export function formatMoneyNumber(amountMinor: number, currency: string, locale: string): string {
  const exponent = exponentForCurrency(currency);
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: exponent,
    maximumFractionDigits: exponent,
  }).format(amountMinor / 10 ** exponent);
}

export function formatEntryDay(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(iso));
}

/** Calendar date (YYYY-MM-DD) rendered without client timezone drift. */
export function formatCalendarDay(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

export function formatEntryTime(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** Server-supplied local hour, mapped to the greeting period copy key. */
export function greetingPeriod(hour: number): "morning" | "afternoon" | "evening" {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  return "evening";
}

export function formatUpcomingDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
  }).format(new Date(iso));
}

/** A short, non-identifying reference for the ledger row. */
export function entryReference(entry: HistoryEntry): string {
  const compact = entry.transactionId.replace(/[^a-zA-Z0-9]/g, "");
  return compact.length > 0 ? compact.slice(-8).toUpperCase() : "—";
}

/** The nearest scheduled payments, ready for the dashboard rail. */
export function upcomingRecurring(items: readonly RecurringItem[], limit = 2): RecurringItem[] {
  return items
    .filter((item): item is RecurringItem & { nextRunAt: string } => item.nextRunAt !== null)
    .sort((left, right) => new Date(left.nextRunAt).getTime() - new Date(right.nextRunAt).getTime())
    .slice(0, limit);
}
