"use client";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveNotificationDestination } from "@/lib/notifications";
import { useTranslations } from "@/lib/i18n";
import type { NotificationItem } from "../queries";

export function NotificationCard({
  item,
  pending,
  onOpen,
  onMarkRead,
}: {
  item: NotificationItem;
  pending: boolean;
  onOpen(item: NotificationItem): void;
  onMarkRead(id: string): void;
}): React.JSX.Element {
  const t = useTranslations("notifications");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{item.title}</CardTitle>
        <CardDescription>{item.body}</CardDescription>
      </CardHeader>
      <CardContent className="flex-row flex-wrap gap-2">
        {resolveNotificationDestination(item.href) ? (
          <Button size="sm" variant="outline" disabled={pending} onPress={() => onOpen(item)}>
            {t("open")}
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          disabled={pending || item.readAt !== null}
          onPress={() => onMarkRead(item.id)}
        >
          {item.readAt ? t("read") : t("markRead")}
        </Button>
      </CardContent>
    </Card>
  );
}
