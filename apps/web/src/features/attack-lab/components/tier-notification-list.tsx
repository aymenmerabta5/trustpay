"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { shortHash, type TierShowcaseNotification } from "../tier-model";

export function TierNotificationList({
  notifications,
}: {
  notifications: readonly TierShowcaseNotification[];
}): React.JSX.Element {
  const t = useTranslations("lab");
  if (notifications.length === 0) {
    return <p className="text-xs text-muted-foreground">{t("tiers.noNotifications")}</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {notifications.map((notification) => (
        <li
          key={`${notification.kind}-${notification.recipientUserId}`}
          className="rounded-md border border-border bg-muted/30 p-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={notification.audience === "customer" ? "default" : "secondary"}>
              {t(`tiers.audiences.${notification.audience}` as never)}
            </Badge>
            <Badge variant={notification.delivered ? "outline" : "destructive"}>
              {notification.delivered
                ? t("tiers.notificationDelivered")
                : t("tiers.notificationFailed")}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {notification.recipientName ?? notification.recipientUserId}
            </span>
          </div>
          <p className="mt-1.5 text-sm font-medium" dir="auto">
            {notification.title}
          </p>
          <p className="mt-0.5 text-xs leading-5 text-muted-foreground" dir="auto">
            {notification.body}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
            <code dir="ltr" className="font-mono">
              {notification.kind}
            </code>
            {notification.notificationId ? (
              <code dir="ltr" className="font-mono">
                {shortHash(notification.notificationId)}
              </code>
            ) : null}
            {notification.failureCode ? (
              <span dir="ltr" className="font-mono">
                {notification.failureCode}
              </span>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
