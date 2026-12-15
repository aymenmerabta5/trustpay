export const INTERNAL_NOTIFICATION_DESTINATIONS = [
  "/",
  "/dashboard",
  "/notifications",
  "/settings",
] as const;

export type NotificationDestination = (typeof INTERNAL_NOTIFICATION_DESTINATIONS)[number];

export function resolveNotificationDestination(value: unknown): NotificationDestination | null {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\")
  )
    return null;
  let parsed: URL;
  try {
    parsed = new URL(value, "https://ghostinit.internal");
  } catch {
    return null;
  }
  if (parsed.origin !== "https://ghostinit.internal" || parsed.search || parsed.hash) return null;
  const normalized =
    parsed.pathname.length > 1 && parsed.pathname.endsWith("/")
      ? parsed.pathname.slice(0, -1)
      : parsed.pathname;
  for (const destination of INTERNAL_NOTIFICATION_DESTINATIONS) {
    if (destination === normalized) return destination;
  }
  return null;
}

export interface NotificationItem {
  id: string;
  type: string;
  payload: unknown;
  readAt: string | Date | null;
  createdAt: string | Date;
}

export interface FormattedNotification {
  title: string;
  message: string | null;
}

export interface NotificationLink {
  href: NotificationDestination;
}

// Extend for your domain. Example:
// export const NOTIFICATION_TITLES: Record<string, string> = {
//   billing_past_due: "Payment past due",
//   team_invite: "Team invite",
// };
const NOTIFICATION_TITLES: Record<string, string> = {};

function asRecord(payload: unknown): Record<string, unknown> | null {
  return payload && typeof payload === "object" && !Array.isArray(payload)
    ? (payload as Record<string, unknown>)
    : null;
}

function readText(record: Record<string, unknown> | null, key: string): string | null {
  const value = record?.[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function humanize(type: string): string {
  return type
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .replaceAll(".", " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatNotification(type: string, payload: unknown): FormattedNotification {
  const record = asRecord(payload);
  const storedTitle = readText(record, "title");
  const title = storedTitle ?? NOTIFICATION_TITLES[type] ?? humanize(type);
  const message = readText(record, "message") ?? readText(record, "body");
  return { title, message };
}

const RELATIVE_TIME_UNITS: ReadonlyArray<readonly [Intl.RelativeTimeFormatUnit, number]> = [
  ["year", 60 * 60 * 24 * 365],
  ["month", 60 * 60 * 24 * 30],
  ["week", 60 * 60 * 24 * 7],
  ["day", 60 * 60 * 24],
  ["hour", 60 * 60],
  ["minute", 60],
];

export function formatRelativeTime(
  value: string | Date,
  locale: string,
  now: Date = new Date(),
): string | null {
  const date = value instanceof Date ? value : new Date(value);
  const timestamp = date.getTime();
  if (Number.isNaN(timestamp)) return null;
  const deltaSeconds = Math.round((timestamp - now.getTime()) / 1000);
  const magnitude = Math.abs(deltaSeconds);
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
  for (const [unit, unitSeconds] of RELATIVE_TIME_UNITS) {
    if (magnitude >= unitSeconds) {
      const amount = Math.sign(deltaSeconds) * Math.round(magnitude / unitSeconds);
      return formatter.format(amount, unit);
    }
  }
  return formatter.format(0, "second");
}

export function formatAbsoluteTime(value: string | Date, locale: string): string | null {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function getNotificationHref(_type: string, payload: unknown): NotificationLink | null {
  const rec = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const href = resolveNotificationDestination(rec.href ?? "/notifications");
  return href ? { href } : null;
}
