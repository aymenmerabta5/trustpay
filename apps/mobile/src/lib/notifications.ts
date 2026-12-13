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
