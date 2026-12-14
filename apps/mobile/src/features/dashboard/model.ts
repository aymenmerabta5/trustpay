export const DASHBOARD_RANGES = [7, 30, 90] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

/** Role string from a session user, tolerating providers that omit it. */
export function authUserRole(value: unknown): string {
  if (typeof value !== "object" || value === null) return "user";
  const role = Reflect.get(value, "role");
  return typeof role === "string" ? role : "user";
}

export function isAdminRole(role: string): boolean {
  return role === "admin" || role === "superAdmin";
}

export function initialsFor(name?: string | null, email?: string | null): string {
  const source = (name || email || "U").trim();
  return source
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

const ENTRY_KIND_KEYS = {
  topup: "topup",
  withdrawal: "withdrawal",
  transfer: "transfer",
  checkout: "checkout",
  refund: "refund",
  escrow_capture: "escrow_capture",
  payout: "payout",
} as const;

export type LedgerKindKey = (typeof ENTRY_KIND_KEYS)[keyof typeof ENTRY_KIND_KEYS];

/** Translation key under the `kinds` namespace for a ledger kind, when known. */
export function entryKindKey(kind: string): LedgerKindKey | null {
  return ENTRY_KIND_KEYS[kind as keyof typeof ENTRY_KIND_KEYS] ?? null;
}

export function prettyKind(kind: string): string {
  return kind
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** Short UTC day label for chart ticks (e.g. "Dec 14"). */
export function formatShortDay(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00.000Z`));
}

export interface ActivityBucketLike {
  date: string;
  inflowMinor: number;
  outflowMinor: number;
  entries: number;
}

export interface ActivityChunk {
  key: string;
  from: string;
  to: string;
  inflowMinor: number;
  outflowMinor: number;
  entries: number;
}

/**
 * Groups daily buckets into at most `maxBars` equal chunks so the native bar
 * strip keeps a readable, tappable width on small screens. A 7-day range stays
 * daily; 30 and 90 days aggregate into multi-day bars.
 */
export function chunkActivity(
  buckets: readonly ActivityBucketLike[],
  maxBars = 12,
): ActivityChunk[] {
  if (buckets.length === 0) return [];
  const chunkSize = Math.max(1, Math.ceil(buckets.length / maxBars));
  const chunks: ActivityChunk[] = [];
  for (let index = 0; index < buckets.length; index += chunkSize) {
    const slice = buckets.slice(index, index + chunkSize);
    const first = slice[0]!;
    const last = slice[slice.length - 1]!;
    chunks.push({
      key: first.date,
      from: first.date,
      to: last.date,
      inflowMinor: slice.reduce((total, bucket) => total + bucket.inflowMinor, 0),
      outflowMinor: slice.reduce((total, bucket) => total + bucket.outflowMinor, 0),
      entries: slice.reduce((total, bucket) => total + bucket.entries, 0),
    });
  }
  return chunks;
}

export function formatChunkRange(chunk: ActivityChunk, locale: string): string {
  if (chunk.from === chunk.to) return formatShortDay(chunk.from, locale);
  return `${formatShortDay(chunk.from, locale)} – ${formatShortDay(chunk.to, locale)}`;
}

/** Range label key under the local `dashboardHome` fragment. */
export function rangeTranslationKey(range: DashboardRange): string {
  return `activity.range${range}`;
}
