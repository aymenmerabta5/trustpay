import {
  createSelfNotificationAction,
  markNotificationReadAction,
  registerNotificationDeviceAction,
} from "@/app/notifications/actions";

export function publishSelfNotification(input: { title: string; body: string }) {
  return createSelfNotificationAction(input);
}
export function markNotificationRead(notificationId: string) {
  return markNotificationReadAction({ notificationId });
}
export function registerNotificationDevice(platform: "web" | "ios" | "android", pushToken: string) {
  return registerNotificationDeviceAction({ platform, pushToken });
}
