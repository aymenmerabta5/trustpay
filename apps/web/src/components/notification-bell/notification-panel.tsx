"use client";
import type * as React from "react";
import { ArrowRight, Bell } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { PopoverDescription, PopoverTitle } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import type { NotificationItem } from "@/lib/notifications";
import { useSurfaceLocale, useSurfaceTranslations } from "@/lib/translations";
import { NotificationRow } from "./notification-row";

export function NotificationPanel({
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
  const locale = useSurfaceLocale();
  const unread = notifications.filter((notification) => notification.readAt === null).length;
  return (
    <>
      <header className="flex flex-col gap-0.5 border-b border-border/70 px-4 pb-3 pt-4">
        <div className="flex items-center justify-between gap-3">
          <PopoverTitle className="text-sm font-semibold leading-5">{t("title")}</PopoverTitle>
          {unread > 0 ? (
            <Badge aria-hidden className="rounded-full px-1.5 text-[10px] tabular-nums">
              {unread}
            </Badge>
          ) : null}
        </div>
        <PopoverDescription className="text-xs leading-5">{t("description")}</PopoverDescription>
      </header>

      {loadError || actionError ? (
        <Alert variant="destructive" className="mx-2 mt-2 px-3 py-2.5">
          <AlertDescription className="flex flex-col items-start gap-2 text-xs leading-5">
            <span className="font-medium">{t("unavailable")}</span>
            {loadError && onRetry ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs"
                onClick={onRetry}
              >
                {t("retry")}
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {loading ? (
        <div className="flex flex-col gap-1 p-2" aria-hidden>
          {[0, 1, 2].map((index) => (
            <div key={index} className="flex items-start gap-3 rounded-lg px-2.5 py-2.5">
              <Skeleton className="size-8 shrink-0 rounded-full" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-3 w-2/5" />
                <Skeleton className="h-3 w-full" />
              </div>
            </div>
          ))}
        </div>
      ) : notifications.length === 0 ? (
        loadError ? null : (
          <Empty className="rounded-none border-0 bg-transparent px-6 py-10">
            <EmptyHeader className="gap-1.5">
              <EmptyMedia variant="icon" className="mb-1">
                <Bell aria-hidden />
              </EmptyMedia>
              <EmptyTitle className="text-sm font-semibold">{t("empty")}</EmptyTitle>
              <EmptyDescription className="text-xs leading-5">{t("description")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )
      ) : (
        <ul className="flex max-h-[min(24rem,60vh)] flex-col overflow-y-auto overscroll-contain p-1.5 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-1.5">
          {notifications.map((notification) => (
            <NotificationRow
              key={notification.id}
              notification={notification}
              locale={locale}
              pending={pendingId === notification.id}
              disabled={pendingId !== null}
              unreadLabel={t("unread")}
              onActivate={onActivate}
            />
          ))}
        </ul>
      )}

      {onViewAll ? (
        <div className="border-t border-border/70 p-1.5">
          <Button
            type="button"
            variant="ghost"
            className="h-8 w-full justify-center gap-1.5 text-xs font-medium"
            onClick={onViewAll}
          >
            {t("viewAll")}
            <ArrowRight className="size-3.5 rtl:rotate-180" aria-hidden />
          </Button>
        </div>
      ) : null}
    </>
  );
}
