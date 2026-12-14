import * as React from "react";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { useRouter } from "expo-router";
import { resolveNotificationDestination } from "@/lib/notifications";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export function PushNotificationObserver(): null {
  const router = useRouter();
  const handledResponse = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (Platform.OS === "web") return;
    function navigateResponse(response: Notifications.NotificationResponse): void {
      if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
        Notifications.clearLastNotificationResponse();
        return;
      }
      const identifier = response.notification.request.identifier;
      if (handledResponse.current === identifier) return;
      handledResponse.current = identifier;
      const destination = resolveNotificationDestination(
        response.notification.request.content.data?.href,
      );
      Notifications.clearLastNotificationResponse();
      if (!destination) return;
      router.push(destination);
    }

    const response = Notifications.addNotificationResponseReceivedListener(navigateResponse);
    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse) navigateResponse(lastResponse);
    return () => {
      response.remove();
    };
  }, [router]);

  return null;
}

/**
 * Additive (A12 Wave 1): return the existing Expo push token only when push
 * permission was already granted — never prompts. Returns `null` on web,
 * non-device, ungranted, or missing EAS project id. The token is returned to
 * the caller for registration and must never be logged.
 */
export async function getExistingExpoPushToken(): Promise<string | null> {
  if (Platform.OS === "web" || !Device.isDevice) return null;
  const { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (typeof projectId !== "string" || projectId.length === 0) return null;
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

export function usePushNotifications(): {
  expoPushToken: string | null;
  permissionStatus: string | null;
  requestPermission: () => Promise<string | null>;
} {
  const [expoPushToken, setExpoPushToken] = React.useState<string | null>(null);
  const [permissionStatus, setPermissionStatus] = React.useState<string | null>(null);

  const requestPermission = React.useCallback(async (): Promise<string | null> => {
    if (!Device.isDevice) {
      console.warn("[push] Must use physical device for push notifications");
      return null;
    }
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "default",
        importance: Notifications.AndroidImportance.MAX,
      });
    }
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    setPermissionStatus(finalStatus);
    if (finalStatus !== "granted") return null;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (typeof projectId !== "string" || projectId.length === 0) {
      throw new Error("Expo push notifications require an EAS project ID; run eas init first");
    }
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    setExpoPushToken(token);
    return token;
  }, []);

  return { expoPushToken, permissionStatus, requestPermission };
}
