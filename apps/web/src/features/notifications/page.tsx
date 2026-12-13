"use client";
import type * as React from "react";
import { NotificationsWorkspace } from "./components/notifications-workspace";
import { useNotificationWorkspace } from "./use-notification-workspace";
import type { NotificationItem, NotificationScope } from "./queries";
export function NotificationsPage({
  initialItems,
  initialScope,
}: {
  initialItems: NotificationItem[];
  initialScope?: NotificationScope;
}): React.JSX.Element {
  return <NotificationsWorkspace {...useNotificationWorkspace(initialItems, initialScope)} />;
}
