"use client";
import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useTranslations } from "@/lib/i18n";
import type { NotificationItem } from "../queries";
import { NotificationCard } from "./notification-card";

export function NotificationInbox({
  items,
  pending,
  loading,
  refreshing,
  loadError,
  displayedError,
  onRefresh,
  onOpen,
  onMarkRead,
}: {
  items: NotificationItem[];
  pending: boolean;
  loading: boolean;
  refreshing: boolean;
  loadError: boolean;
  displayedError: string | null;
  onRefresh(): void;
  onOpen(item: NotificationItem): void;
  onMarkRead(id: string): void;
}): React.JSX.Element {
  const t = useTranslations("notifications");
  return (
    <View className="gap-2">
      {displayedError ? (
        <Alert variant="destructive" accessibilityLiveRegion="assertive">
          <AlertTitle>{t("unavailable")}</AlertTitle>
          <AlertDescription>{displayedError}</AlertDescription>
          {loadError ? (
            <Button
              variant="outline"
              size="sm"
              disabled={pending || refreshing}
              onPress={onRefresh}
            >
              {t("retry")}
            </Button>
          ) : null}
        </Alert>
      ) : null}
      {loading && items.length === 0 ? (
        <>
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </>
      ) : items.length === 0 ? (
        loadError ? null : (
          <Card>
            <CardHeader>
              <CardTitle>{t("empty")}</CardTitle>
              <CardDescription>{t("description")}</CardDescription>
            </CardHeader>
          </Card>
        )
      ) : (
        items.map((item) => (
          <NotificationCard
            key={item.id}
            item={item}
            pending={pending}
            onOpen={onOpen}
            onMarkRead={onMarkRead}
          />
        ))
      )}
    </View>
  );
}
