const ENTRY_KIND_KEYS = {
  topup: "recent.kinds.topup",
  withdrawal: "recent.kinds.withdrawal",
  transfer: "recent.kinds.transfer",
  checkout: "recent.kinds.checkout",
  refund: "recent.kinds.refund",
  escrow_capture: "recent.kinds.escrow_capture",
  payout: "recent.kinds.payout",
  adjustment: "recent.kinds.adjustment",
} as const;

export const DASHBOARD_RANGES = [7, 30, 90] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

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

/** Short UTC date for chart ticks (e.g. "Dec 14"). */
export function formatShortDay(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00.000Z`));
}

export function formatEntryDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function rangeTranslationKey(range: DashboardRange): string {
  return `home.activity.range${range}`;
}
