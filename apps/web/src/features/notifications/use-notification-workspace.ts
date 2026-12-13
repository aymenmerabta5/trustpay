"use client";
import { useAppForm, useStore } from "@/components/ui/form";
import { useRouter } from "next/navigation";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { resolveNotificationDestination } from "@/lib/notifications";
import {
  useNotificationInbox,
  useInvalidateNotificationInbox,
  type NotificationItem,
  type NotificationScope,
} from "./queries";
import { markNotificationRead, publishSelfNotification } from "./mutations";
import { useSurfaceTranslations } from "@/lib/translations";

type NotificationAction =
  | { kind: "publish"; title: string; body: string }
  | { kind: "mark"; id: string }
  | { kind: "open"; item: NotificationItem };
export function useNotificationWorkspace(
  initialItems?: NotificationItem[],
  initialScope?: NotificationScope,
) {
  const t = useSurfaceTranslations("notifications");
  const router = useRouter();

  const inbox = useNotificationInbox(initialItems, initialScope);
  const invalidateInbox = useInvalidateNotificationInbox();
  const form = useAppForm({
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
    async (action: NotificationAction, _isCurrent) => {
      if (action.kind === "publish") {
        await publishSelfNotification(action);
      } else if (action.kind === "mark") await markNotificationRead(action.id);
      else if (action.kind === "open") {
        const destination = resolveNotificationDestination(action.item.href);
        if (destination && action.item.readAt === null) await markNotificationRead(action.item.id);
        return { destination };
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
  };
}
