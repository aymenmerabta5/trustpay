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

function humanize(type: string): string {
  return type
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatNotification(type: string, payload: unknown): FormattedNotification {
  const title = NOTIFICATION_TITLES[type] ?? humanize(type);
  let message: string | null = null;
  if (payload && typeof payload === "object") {
    const rec = payload as Record<string, unknown>;
    if (typeof rec.message === "string") message = rec.message;
    else if (typeof rec.title === "string") message = String(rec.title);
  }
  return { title, message };
}

export function getNotificationHref(_type: string, payload: unknown): NotificationLink | null {
  const rec = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const href = resolveNotificationDestination(rec.href ?? "/notifications");
  return href ? { href } : null;
}
