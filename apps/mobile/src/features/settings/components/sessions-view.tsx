"use client";
import * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import { useSurfaceTranslations } from "@/lib/translations";
import { sessionDevice } from "../model";

import type { IdentitySessions } from "../use-identity-sessions";
export function SessionsView({ model }: { model: IdentitySessions }): React.JSX.Element {
  const t = useSurfaceTranslations("settings");
  const { locale } = usePlatformI18n();
  const dateFormatter = React.useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }),
    [locale],
  );
  const listVisible = model.isLoading || model.readSucceeded || model.sessions.length > 0;
  return (
    <Card>
      <CardHeader>
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>{t("sessions.title")}</CardTitle>
          {model.readSucceeded || model.sessions.length > 0 ? (
            <Badge variant="secondary">{model.sessions.length}</Badge>
          ) : null}
        </View>
        <CardDescription>{t("sessions.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        {model.error ? (
          <Alert accessibilityRole="alert" variant="destructive">
            <AlertTitle>{t("sessions.errorTitle")}</AlertTitle>
            <AlertDescription>{t("sessions.genericError")}</AlertDescription>
          </Alert>
        ) : null}
        <View className="flex-row flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={model.isRefreshing} onPress={model.refresh}>
            <Text>{t(model.isRefreshing ? "sessions.loading" : "sessions.refresh")}</Text>
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={model.sessions.length <= 1 || model.isRevokingOthers}
            onPress={model.revokeOtherSessions}
          >
            <Text>
              {t(model.isRevokingOthers ? "sessions.revokingOthers" : "sessions.revokeOthers")}
            </Text>
          </Button>
        </View>
        {listVisible ? (
          model.isLoading ? (
            <View
              accessibilityRole="progressbar"
              accessibilityLabel={t("sessions.loading")}
              className="gap-2"
            >
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-16 w-full" />
              ))}
            </View>
          ) : model.sessions.length === 0 ? (
            <Text className="text-sm text-muted-foreground">{t("sessions.empty")}</Text>
          ) : (
            <View className="gap-2">
              {model.sessions.map((session) => {
                const isCurrent = session.id === model.currentSessionId;
                const isRevoking = model.pendingSessionId === session.id;
                const device = sessionDevice(session.userAgent);
                const deviceLabel =
                  device.browser && device.platform
                    ? t("sessions.deviceSummary", {
                        browser: device.browser,
                        platform: device.platform,
                      })
                    : (device.browser ?? device.platform ?? t("sessions.unknownDevice"));
                const ipAddress = session.ipAddress?.trim();
                return (
                  <View key={session.id} className="gap-2 rounded-xl border border-border p-3">
                    <View className="flex-row flex-wrap items-center gap-2">
                      <Text className="min-w-0 flex-1 text-sm font-medium" numberOfLines={1}>
                        {deviceLabel}
                      </Text>
                      {isCurrent ? (
                        <Badge variant="secondary">{t("sessions.current")}</Badge>
                      ) : null}
                    </View>
                    <Text className="text-xs text-muted-foreground">
                      {ipAddress ? (
                        <>
                          <Text style={{ writingDirection: "ltr" }}>{ipAddress}</Text>
                          {" • "}
                        </>
                      ) : null}
                      {t("sessions.expiresAt", {
                        date: dateFormatter.format(new Date(session.expiresAt)),
                      })}
                    </Text>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isCurrent || isRevoking}
                      onPress={() => model.revokeSession(session.id)}
                    >
                      <Text>{t(isRevoking ? "sessions.revoking" : "sessions.revoke")}</Text>
                    </Button>
                  </View>
                );
              })}
            </View>
          )
        ) : null}
      </CardContent>
    </Card>
  );
}
