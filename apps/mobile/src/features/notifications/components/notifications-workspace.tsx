"use client";
import type * as React from "react";
import { RefreshControl, ScrollView, View, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "@/lib/i18n";
import type { useNotificationWorkspace } from "../use-notification-workspace";
import { NotificationComposer } from "./notification-composer";
import { NotificationInbox } from "./notification-inbox";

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
  pushPermission,
  enablePush,
  openPushSettings,
}: ReturnType<typeof useNotificationWorkspace>): React.JSX.Element {
  const t = useTranslations("notifications");
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      className="flex-1 bg-background"
      refreshControl={<RefreshControl refreshing={refreshing && !loading} onRefresh={refresh} />}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      alwaysBounceVertical
      contentContainerStyle={{ paddingBottom: insets.bottom }}
    >
      <View className="gap-4 p-5">
        <Text accessibilityRole="header" className="text-2xl font-bold">
          {t("title")}
        </Text>
        <Text className="text-sm text-muted-foreground">{t("description")}</Text>
        <NotificationComposer
          title={title}
          body={body}
          pending={pending}
          pushPermission={pushPermission}
          onTitleChange={setTitle}
          onBodyChange={setBody}
          onSubmit={publish}
          onEnablePush={enablePush}
          onOpenPushSettings={openPushSettings}
        />
        <NotificationInbox
          items={items}
          pending={pending}
          loading={loading}
          refreshing={refreshing}
          loadError={loadError}
          displayedError={displayedError}
          onRefresh={refresh}
          onOpen={open}
          onMarkRead={markRead}
        />
      </View>
    </ScrollView>
  );
}
