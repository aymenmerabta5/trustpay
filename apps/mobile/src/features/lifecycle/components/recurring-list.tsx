"use client";

import type * as React from "react";
import { Text, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinor, type RecurringListView } from "../models";

export function RecurringList({
  list,
  pending,
  t,
}: {
  list: RecurringListView;
  pending: boolean;
  t: (key: string) => string;
}): React.JSX.Element {
  if (list.loading && list.items.length === 0) {
    return (
      <Card>
        <CardContent className="gap-2 pt-6">
          <Text className="text-sm text-muted-foreground">{t("recurring.title")}…</Text>
        </CardContent>
      </Card>
    );
  }
  if (list.error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{t("recurring.title")}</AlertTitle>
        <AlertDescription>{list.error}</AlertDescription>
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
            <View key={item.id} className="gap-2 rounded-lg border p-3">
              <Text className="font-medium">
                {formatMinor(item.amountMinor, item.currency)}
                {` · ${t(`recurring.intervals.${item.interval}`)} · ${t(`status.${item.status}`)}`}
              </Text>
              <Text className="text-sm text-muted-foreground">
                {`${t("recurring.nextRun")}: ${item.nextRunAt ? new Date(item.nextRunAt).toLocaleDateString() : "—"}`}
              </Text>
              {item.runs && item.runs.length > 0 ? (
                <View className="gap-1">
                  <Text className="text-sm font-medium">{t("recurring.history")}</Text>
                  {item.runs.slice(-5).map((run, index) => (
                    <Text
                      key={`${run.scheduledFor}-${index}`}
                      className="text-sm text-muted-foreground"
                    >
                      {`${new Date(run.scheduledFor).toLocaleDateString()} · ${t(`status.${run.status}`)}`}
                    </Text>
                  ))}
                </View>
              ) : null}
              <View className="flex-row flex-wrap gap-2">
                {item.status === "active" ? (
                  <Button
                    variant="outline"
                    disabled={pending}
                    isLoading={pending}
                    onPress={() => list.pause(item.id)}
                  >
                    {t("recurring.pause")}
                  </Button>
                ) : null}
                {item.status === "paused" ? (
                  <Button
                    variant="outline"
                    disabled={pending}
                    isLoading={pending}
                    onPress={() => list.resume(item.id)}
                  >
                    {t("recurring.resume")}
                  </Button>
                ) : null}
                {item.status === "active" || item.status === "paused" ? (
                  <Button
                    variant="outline"
                    disabled={pending}
                    isLoading={pending}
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
