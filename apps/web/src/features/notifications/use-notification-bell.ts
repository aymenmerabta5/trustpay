"use client";
import { useRouter } from "next/navigation";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { getNotificationHref, type NotificationItem } from "@/lib/notifications";
import { useNotificationInbox, useInvalidateNotificationInbox } from "./queries";
import { markNotificationRead } from "./mutations";

export function useNotificationBell() {
  const router = useRouter();
  const inbox = useNotificationInbox();
  const invalidateInbox = useInvalidateNotificationInbox();
  const mutation = useAuthOwnedMutation(async (item: NotificationItem, isCurrent) => {
    if (item.readAt === null) await markNotificationRead(item.id);
    if (isCurrent()) await invalidateInbox();
    const destination = getNotificationHref(item.type, item.payload);
    if (isCurrent() && destination) router.push(destination.href);
    return item.id;
  });
  return {
    notifications: (inbox.data ?? []).map((item) => ({
      id: item.id,
      type: item.kind,
      payload: { title: item.title, message: item.body, href: item.href },
      readAt: item.readAt,
      createdAt: item.createdAt,
    })),
    loading: inbox.isPending,
    loadError: Boolean(inbox.error),
    actionError: Boolean(mutation.error),
    pendingId: mutation.isPending ? (mutation.variables?.id ?? null) : null,
    onRetry: () => {
      mutation.reset();
      void inbox.refetch();
    },
    onActivate: (item: NotificationItem) => {
      void mutation.run(item);
    },
    onViewAll: () => {
      router.push("/notifications");
    },
  };
}
