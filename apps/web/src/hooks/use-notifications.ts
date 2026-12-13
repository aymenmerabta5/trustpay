"use client";
import { useMemo } from "react";
import { formatNotification } from "@/lib/notifications";

export function useNotifications(
  notifications: Array<{ type: string; payload: unknown; readAt: string | null }>,
) {
  return useMemo(() => {
    return notifications.map((n) => ({
      ...n,
      formatted: formatNotification(n.type, n.payload),
    }));
  }, [notifications]);
}
