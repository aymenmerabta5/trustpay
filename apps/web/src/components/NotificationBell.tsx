"use client";
import type * as React from "react";
import { Bell } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  formatNotification,
  type NotificationItem as BellNotificationItem,
} from "@/lib/notifications";
import { useSurfaceTranslations } from "@/lib/translations";

export type NotificationItem = BellNotificationItem;

export function NotificationBell({
  notifications,
  onActivate,
  loading = false,
  loadError = false,
  onRetry,
  pendingId = null,
  actionError = false,
}: {
  notifications: NotificationItem[];
  onActivate?(notification: NotificationItem): void;
  loading?: boolean;
  loadError?: boolean;
  onRetry?(): void;
  pendingId?: string | null;
  actionError?: boolean;
}): React.JSX.Element {
  const t = useSurfaceTranslations("notifications");
  const unread = notifications.filter((notification) => notification.readAt === null).length;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="relative"
            aria-label={t("title")}
          />
        }
      >
        <Bell data-icon="inline-start" aria-hidden />
        {unread > 0 ? (
          <Badge
            variant="secondary"
            className="absolute -top-1 -end-1 size-5 justify-center p-0 text-xs"
          >
            {unread > 9 ? "9+" : unread}
          </Badge>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <div className="flex flex-col gap-1">
          <PopoverTitle>{t("title")}</PopoverTitle>
          <PopoverDescription>{t("description")}</PopoverDescription>
        </div>
        {loadError || actionError ? (
          <Alert variant="destructive">
            <AlertDescription>
              {t("unavailable")}
              {loadError && onRetry ? (
                <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                  {t("retry")}
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}
        {loading ? (
          <Skeleton className="mt-3 h-24 w-full" />
        ) : notifications.length === 0 ? (
          loadError ? null : (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{t("empty")}</EmptyTitle>
                <EmptyDescription>{t("description")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )
        ) : (
          <div className="flex max-h-80 flex-col gap-1 overflow-y-auto pt-3">
            {notifications.map((notification) => {
              const formatted = formatNotification(notification.type, notification.payload);
              return (
                <Button
                  key={notification.id}
                  type="button"
                  variant="ghost"
                  className="data-disabled:opacity-50"
                  disabled={pendingId !== null}
                  focusableWhenDisabled
                  aria-busy={pendingId === notification.id}
                  onClick={() => onActivate?.(notification)}
                >
                  <span className="flex min-w-0 flex-col items-start gap-1">
                    <span dir="auto" className="truncate font-medium">
                      {formatted.title}
                    </span>
                    {formatted.message ? (
                      <span dir="auto" className="line-clamp-2 text-muted-foreground">
                        {formatted.message}
                      </span>
                    ) : null}
                  </span>
                </Button>
              );
            })}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
