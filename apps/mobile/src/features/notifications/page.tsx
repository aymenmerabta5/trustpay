"use client";
import type * as React from "react";
import { NotificationsWorkspace } from "./components/notifications-workspace";
import { useNotificationWorkspace } from "./use-notification-workspace";

export function NotificationsPage(): React.JSX.Element {
  return <NotificationsWorkspace {...useNotificationWorkspace()} />;
}
