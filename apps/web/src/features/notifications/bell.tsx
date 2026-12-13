"use client";
import type * as React from "react";
import { NotificationBell } from "@/components/NotificationBell";
import { useNotificationBell } from "./use-notification-bell";
export function NotificationInboxBell(): React.JSX.Element {
  return <NotificationBell {...useNotificationBell()} />;
}
