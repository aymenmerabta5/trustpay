"use client";
import type * as React from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { usePlatformI18n, useTranslations } from "@/lib/i18n";
import { createPushTranslate, type PushPermissionStatus } from "../model";

export function NotificationComposer({
  title,
  body,
  pending,
  pushPermission,
  onTitleChange,
  onBodyChange,
  onSubmit,
  onEnablePush,
  onOpenPushSettings,
}: {
  title: string;
  body: string;
  pending: boolean;
  pushPermission: PushPermissionStatus;
  onTitleChange(value: string): void;
  onBodyChange(value: string): void;
  onSubmit(): void;
  onEnablePush(): void;
  onOpenPushSettings(): void;
}): React.JSX.Element {
  const t = useTranslations("notifications");
  const { locale } = usePlatformI18n();
  const pushT = createPushTranslate(locale);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("create")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        <Input
          accessibilityLabel={t("titleLabel")}
          value={title}
          onChangeText={onTitleChange}
          placeholder={t("titleLabel")}
          maxLength={160}
        />
        <Input
          accessibilityLabel={t("bodyLabel")}
          className="min-h-24 py-3"
          value={body}
          onChangeText={onBodyChange}
          placeholder={t("bodyLabel")}
          multiline
          maxLength={2000}
        />
        <Button disabled={pending || !title.trim()} isLoading={pending} onPress={onSubmit}>
          {t("create")}
        </Button>
        {pushPermission === "granted" ? (
          <Text className="text-sm text-muted-foreground">{pushT("pushEnabled")}</Text>
        ) : pushPermission === "denied" ? (
          <>
            <Text className="text-sm text-muted-foreground">{pushT("pushBlocked")}</Text>
            <Button variant="outline" onPress={onOpenPushSettings}>
              {pushT("pushOpenSettings")}
            </Button>
          </>
        ) : pushPermission === "undetermined" ? (
          <Button variant="outline" disabled={pending} onPress={onEnablePush}>
            {t("enablePush")}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
