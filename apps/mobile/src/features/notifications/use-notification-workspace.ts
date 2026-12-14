"use client";
import { useForm, useStore } from "@tanstack/react-form";
import { Platform } from "react-native";
import * as Device from "expo-device";
import { useRouter } from "expo-router";
import { usePushNotifications } from "@/hooks/use-push";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { resolveNotificationDestination } from "@/lib/notifications";
import {
  useNotificationInbox,
  useInvalidateNotificationInbox,
  type NotificationItem,
  type NotificationScope,
} from "./queries";
import {
  markNotificationRead,
  publishSelfNotification,
  registerNotificationDevice,
} from "./mutations";
import { useTranslations } from "@/lib/i18n";

type NotificationAction =
  | { kind: "publish"; title: string; body: string }
  | { kind: "mark"; id: string }
  | { kind: "open"; item: NotificationItem }
  | { kind: "push" };
export function useNotificationWorkspace(
  initialItems?: NotificationItem[],
  initialScope?: NotificationScope,
) {
  const t = useTranslations("notifications");
  const router = useRouter();
  const push = usePushNotifications();
  const inbox = useNotificationInbox(initialItems, initialScope);
  const invalidateInbox = useInvalidateNotificationInbox();
  const form = useForm({
    defaultValues: { title: t("defaultTitle"), body: t("defaultBody") },
    onSubmit: async ({ value }): Promise<void> => {
      await mutation.run({ kind: "publish", ...value });
    },
  });
  const { title, body } = useStore(form.store, (state) => state.values);
  const setTitle = (value: string): void => {
    form.setFieldValue("title", value);
  };
  const setBody = (value: string): void => {
    form.setFieldValue("body", value);
  };
  const mutation = useAuthOwnedMutation(
    async (action: NotificationAction, isCurrent) => {
      if (action.kind === "publish") {
        await publishSelfNotification(action);
      } else if (action.kind === "mark") await markNotificationRead(action.id);
      else if (action.kind === "open") {
        const destination = resolveNotificationDestination(action.item.href);
        if (destination && action.item.readAt === null) await markNotificationRead(action.item.id);
        return { destination };
      } else {
        const platform = Platform.OS;
        if (platform === "ios" || platform === "android") {
          const token = await push.requestPermission();
          if (isCurrent() && token) await registerNotificationDevice(platform, token);
        }
      }
      return { destination: null };
    },
    {
      onSuccess: async (result, _action, isCurrent) => {
        await invalidateInbox();
        if (isCurrent() && result.destination) {
          router.push(result.destination);
        }
      },
    },
  );
  return {
    title,
    setTitle,
    body,
    setBody,
    items: inbox.data ?? [],
    pending: mutation.isPending,
    loading: inbox.isPending,
    refreshing: inbox.isFetching,
    loadError: Boolean(inbox.error),
    displayedError: mutation.error?.message ?? (inbox.error ? t("unavailable") : null),
    refresh: () => {
      mutation.reset();
      void inbox.refetch();
    },
    publish: () => {
      void form.handleSubmit();
    },
    open: (item: NotificationItem) => {
      void mutation.run({ kind: "open", item });
    },
    markRead: (id: string) => {
      void mutation.run({ kind: "mark", id });
    },
    canEnablePush: (Platform.OS === "ios" || Platform.OS === "android") && Device.isDevice,
    enablePush: () => {
      void mutation.run({ kind: "push" });
    },
  };
}
