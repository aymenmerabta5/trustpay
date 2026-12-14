"use client";
import type * as React from "react";
import { RefreshControl, ScrollView, View, Text } from "react-native";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { resolveNotificationDestination } from "@/lib/notifications";
import type { useNotificationWorkspace } from "../use-notification-workspace";
import { useTranslations } from "@/lib/i18n";

export function NotificationsWorkspace({
  title,
  setTitle,
  body,
  setBody,
  items,
  pending,
  loading,
  refreshing,
  loadError,
  displayedError,
  refresh,
  publish,
  open,
  markRead,
  canEnablePush,
  enablePush,
}: ReturnType<typeof useNotificationWorkspace>): React.JSX.Element {
  const t = useTranslations("notifications");
  return (
    <ScrollView
      className="flex-1 bg-background"
      refreshControl={<RefreshControl refreshing={refreshing && !loading} onRefresh={refresh} />}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      alwaysBounceVertical
      contentContainerClassName="flex-grow"
    >
      <View className="gap-4 p-5">
        <Text accessibilityRole="header" className="text-2xl font-bold">
          {t("title")}
        </Text>
        <Card>
          <CardHeader>
            <CardTitle>{t("create")}</CardTitle>
            <CardDescription>{t("description")}</CardDescription>
          </CardHeader>
          <CardContent className="gap-3">
            <Input
              value={title}
              onChangeText={setTitle}
              placeholder={t("titleLabel")}
              maxLength={160}
            />
            <Input
              className="min-h-24 py-3"
              value={body}
              onChangeText={setBody}
              placeholder={t("bodyLabel")}
              multiline
              maxLength={2000}
            />
            <Button disabled={pending || !title.trim()} isLoading={pending} onPress={publish}>
              {t("create")}
            </Button>
            {canEnablePush ? (
              <Button variant="outline" disabled={pending} onPress={enablePush}>
                {t("enablePush")}
              </Button>
            ) : null}
          </CardContent>
        </Card>
        {displayedError ? (
          <Alert variant="destructive" accessibilityLiveRegion="assertive">
            <AlertTitle>{t("unavailable")}</AlertTitle>
            <AlertDescription>{displayedError}</AlertDescription>
            {loadError ? (
              <Button
                variant="outline"
                size="sm"
                disabled={pending || refreshing}
                onPress={refresh}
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
            <Card key={item.id}>
              <CardHeader>
                <CardTitle>{item.title}</CardTitle>
                <CardDescription>{item.body}</CardDescription>
              </CardHeader>
              <CardContent className="flex-row gap-2">
                {resolveNotificationDestination(item.href) ? (
                  <Button size="sm" variant="outline" disabled={pending} onPress={() => open(item)}>
                    {t("open")}
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending || item.readAt !== null}
                  onPress={() => markRead(item.id)}
                >
                  {item.readAt ? t("read") : t("markRead")}
                </Button>
              </CardContent>
            </Card>
          ))
        )}
      </View>
    </ScrollView>
  );
}
