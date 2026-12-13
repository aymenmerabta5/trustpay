import { orpcClient } from "@/lib/orpc";

export function publishSelfNotification(input: { title: string; body: string }) {
  return orpcClient.notifications.createSelf({
    kind: "user.note",
    title: input.title,
    body: input.body,
    href: "/notifications",
    data: {},
  });
}

export function markNotificationRead(notificationId: string) {
  return orpcClient.notifications.markRead({ notificationId });
}

export function registerNotificationDevice(platform: "web" | "ios" | "android", pushToken: string) {
  return orpcClient.notifications.registerDevice({ platform, pushToken });
}
