"use client";
import type * as React from "react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import {
  formatAbsoluteTime,
  formatNotification,
  formatRelativeTime,
  type NotificationItem,
} from "@/lib/notifications";
import { resolveNotificationIcon, resolveNotificationTone } from "./notification-visuals";

export function NotificationRow({
  notification,
  locale,
  pending,
  disabled,
  unreadLabel,
  onActivate,
}: {
  notification: NotificationItem;
  locale: string;
  pending: boolean;
  disabled: boolean;
  unreadLabel: string;
  onActivate?(notification: NotificationItem): void;
}): React.JSX.Element {
  const formatted = formatNotification(notification.type, notification.payload);
  const Icon = resolveNotificationIcon(notification.type);
  const unread = notification.readAt === null;
  const relative = formatRelativeTime(notification.createdAt, locale);
  const absolute = formatAbsoluteTime(notification.createdAt, locale);
  const createdAt = new Date(notification.createdAt);
  return (
    <li>
      <button
        type="button"
        disabled={disabled}
        aria-busy={pending}
        onClick={() => onActivate?.(notification)}
        className="group flex w-full items-start gap-3 rounded-lg px-2.5 py-2.5 text-start transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-60"
      >
        <span
          className={cn(
            "mt-0.5 grid size-8 shrink-0 place-items-center rounded-full",
            resolveNotificationTone(notification.type),
          )}
        >
          <Icon className="size-4" aria-hidden />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-baseline justify-between gap-2">
            <span
              dir="auto"
              className={cn(
                "truncate text-sm leading-5",
                unread ? "font-semibold" : "font-medium text-foreground/80",
              )}
            >
              {formatted.title}
            </span>
            {relative ? (
              <time
                dateTime={Number.isNaN(createdAt.getTime()) ? undefined : createdAt.toISOString()}
                title={absolute ?? undefined}
                className="shrink-0 text-[11px] leading-5 text-muted-foreground/80 tabular-nums"
              >
                {relative}
              </time>
            ) : null}
          </span>
          {formatted.message ? (
            <span dir="auto" className="line-clamp-2 text-xs leading-5 text-muted-foreground">
              {formatted.message}
            </span>
          ) : null}
        </span>
        {pending ? (
          <Spinner className="mt-1 size-3.5 shrink-0 text-muted-foreground" />
        ) : unread ? (
          <span className="mt-2 size-2 shrink-0 rounded-full bg-primary">
            <span className="sr-only">{unreadLabel}</span>
          </span>
        ) : null}
      </button>
    </li>
  );
}
