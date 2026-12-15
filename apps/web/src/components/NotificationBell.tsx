"use client";
import * as React from "react";
import { Bell } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { NotificationItem as BellNotificationItem } from "@/lib/notifications";
import { useSurfaceTranslations } from "@/lib/translations";
import { NotificationPanel } from "./notification-bell/notification-panel";

export type NotificationItem = BellNotificationItem;

export function NotificationBell({
  notifications,
  onActivate,
  onViewAll,
  loading = false,
  loadError = false,
  onRetry,
  pendingId = null,
  actionError = false,
}: {
  notifications: NotificationItem[];
  onActivate?(notification: NotificationItem): void;
  onViewAll?(): void;
  loading?: boolean;
  loadError?: boolean;
  onRetry?(): void;
  pendingId?: string | null;
  actionError?: boolean;
}): React.JSX.Element {
  const t = useSurfaceTranslations("notifications");
  const [open, setOpen] = React.useState(false);
  const unread = notifications.filter((notification) => notification.readAt === null).length;

  function activate(notification: NotificationItem): void {
    onActivate?.(notification);
    setOpen(false);
  }

  function viewAll(): void {
    onViewAll?.();
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="relative"
            aria-label={unread > 0 ? `${t("title")} (${unread})` : t("title")}
          />
        }
      >
        <Bell data-icon="inline-start" aria-hidden />
        {unread > 0 ? (
          <Badge
            variant="default"
            aria-hidden
            className="absolute -top-0.5 -end-0.5 h-5 min-w-5 justify-center rounded-full border-transparent bg-primary px-1 text-[10px] font-semibold leading-none tabular-nums text-primary-foreground"
          >
            {unread > 9 ? "9+" : unread}
          </Badge>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-[26rem] overflow-hidden p-0">
        <NotificationPanel
          notifications={notifications}
          onActivate={activate}
          onViewAll={onViewAll ? viewAll : undefined}
          loading={loading}
          loadError={loadError}
          onRetry={onRetry}
          pendingId={pendingId}
          actionError={actionError}
        />
      </PopoverContent>
    </Popover>
  );
}
