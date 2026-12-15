import { useRouter } from "expo-router";
import { useNotificationInbox } from "@/features/notifications/queries";

/**
 * Header bell state. The inbox query stays owned by the notifications feature;
 * this workflow hook only projects the unread count and the open action.
 */
export function useNotificationBell(): {
  unreadCount: number;
  open: () => void;
} {
  const router = useRouter();
  const inbox = useNotificationInbox();
  const unreadCount = (inbox.data ?? []).filter((item) => item.readAt === null).length;
  return {
    unreadCount,
    open: () => router.push("/notifications"),
  };
}
