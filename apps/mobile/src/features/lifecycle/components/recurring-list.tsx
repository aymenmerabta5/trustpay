"use client";

import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import { formatMinor, type RecurringListView } from "../models";

function formatDate(value: string | null, locale?: string): string {
  return value
    ? new Date(value).toLocaleDateString(locale, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "—";
}

export function RecurringList({
  list,
  pending,
  t,
}: {
  list: RecurringListView;
  pending: boolean;
  t: (key: string) => string;
}): React.JSX.Element {
  const { locale } = usePlatformI18n();
  if (list.loading && list.items.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("recurring.title")}</CardTitle>
        </CardHeader>
        <CardContent className="gap-2">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </CardContent>
      </Card>
    );
  }
  if (list.error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{t("recurring.title")}</AlertTitle>
        <AlertDescription>{list.error}</AlertDescription>
        <Button variant="outline" size="sm" className="mt-2 self-start" onPress={list.retry}>
          {t("common.retry")}
        </Button>
      </Alert>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("recurring.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-4">
        {list.items.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("recurring.empty")}</Text>
        ) : (
          list.items.map((item) => (
            <View key={item.id} className="gap-3 rounded-lg border border-border p-3">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text className="font-medium" style={{ writingDirection: "ltr" }}>
                  {formatMinor(item.amountMinor, item.currency, locale)}
                </Text>
                <Text className="text-sm text-muted-foreground">
                  {t(`recurring.intervals.${item.interval}`)}
                </Text>
                <Badge variant="secondary">{t(`status.${item.status}`)}</Badge>
              </View>
              <View className="gap-1">
                <View className="flex-row justify-between gap-2">
                  <Text className="text-sm text-muted-foreground">{t("recurring.nextRun")}</Text>
                  <Text className="text-sm">{formatDate(item.nextRunAt, locale)}</Text>
                </View>
                <View className="flex-row justify-between gap-2">
                  <Text className="text-sm text-muted-foreground">{t("recurring.lastRun")}</Text>
                  <Text className="text-sm">{formatDate(item.lastRunAt, locale)}</Text>
                </View>
              </View>
              {item.runs && item.runs.length > 0 ? (
                <View className="gap-1">
                  <Text className="text-sm font-medium">{t("recurring.history")}</Text>
                  {item.runs.slice(-5).map((run, index) => (
                    <Text
                      key={`${run.scheduledFor}-${index}`}
                      className="text-sm text-muted-foreground"
                    >
                      <Text style={{ writingDirection: "ltr" }}>
                        {formatDate(run.scheduledFor, locale)}
                      </Text>
                      {` · ${t(`status.${run.status}`)}`}
                      {run.reason ? ` · ${t("recurring.runReason")}: ${run.reason}` : ""}
                    </Text>
                  ))}
                </View>
              ) : null}
              <View className="flex-row flex-wrap gap-2">
                {item.status === "active" ? (
                  <Button
                    variant="outline"
                    disabled={pending}
                    accessibilityLabel={`${t("recurring.pause")} ${formatMinor(item.amountMinor, item.currency, locale)}`}
                    onPress={() => list.pause(item.id)}
                  >
                    {t("recurring.pause")}
                  </Button>
                ) : null}
                {item.status === "paused" ? (
                  <Button
                    variant="outline"
                    disabled={pending}
                    accessibilityLabel={`${t("recurring.resume")} ${formatMinor(item.amountMinor, item.currency, locale)}`}
                    onPress={() => list.resume(item.id)}
                  >
                    {t("recurring.resume")}
                  </Button>
                ) : null}
                {item.status === "active" || item.status === "paused" ? (
                  <Button
                    variant="outline"
                    disabled={pending}
                    accessibilityLabel={`${t("recurring.cancel")} ${formatMinor(item.amountMinor, item.currency, locale)}`}
                    onPress={() => list.cancel(item.id)}
                  >
                    {t("recurring.cancel")}
                  </Button>
                ) : null}
              </View>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}
