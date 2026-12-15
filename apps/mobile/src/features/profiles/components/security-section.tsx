"use client";
import type * as React from "react";
import { Text, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlatformI18n } from "@/lib/i18n";
import { createProfilesTranslate } from "../model";
import type { SecurityCenterWorkspace } from "../use-security-center";

export function SecuritySectionView({
  loading,
  twoFactorEnabled,
  sessions,
  activeCount,
  error,
  retry,
}: SecurityCenterWorkspace): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("securityTitle")}</CardTitle>
        <CardDescription>{t("securityDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        {error ? (
          <Alert accessibilityRole="alert" variant="destructive">
            <AlertTitle>{t("errorTitle")}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {error ? (
          <Button variant="outline" onPress={retry}>
            {t("retry")}
          </Button>
        ) : null}
        {loading ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <>
            <View className="flex-row flex-wrap items-center gap-2">
              <Badge variant={twoFactorEnabled ? "default" : "secondary"}>
                {twoFactorEnabled ? t("twoFactorEnabled") : t("twoFactorDisabled")}
              </Badge>
              <Text className="text-sm text-muted-foreground">
                {t("sessionsActive", { count: activeCount })}
              </Text>
            </View>
            {sessions.length === 0 ? (
              <Text className="text-sm text-muted-foreground">{t("noSessions")}</Text>
            ) : (
              sessions.map((session) => (
                <View
                  key={session.id}
                  className="flex-row flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2"
                >
                  <Text className="min-w-0 flex-1 text-sm" numberOfLines={1}>
                    {session.userAgent ?? session.ipAddress ?? session.id}
                  </Text>
                  {session.ipAddress ? (
                    <Text
                      className="text-xs text-muted-foreground"
                      style={{ writingDirection: "ltr" }}
                    >
                      {session.ipAddress}
                    </Text>
                  ) : null}
                  {session.isCurrent ? <Badge>{t("currentDevice")}</Badge> : null}
                </View>
              ))
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
