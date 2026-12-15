"use client";

import type * as React from "react";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import { formatMinor, type DisputeListView } from "../models";

const STATUS_FILTERS = ["open", "under_review", "resolved", "withdrawn"] as const;

export function DisputeList({
  list,
  t,
}: {
  list: DisputeListView;
  t: (key: string) => string;
}): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const [status, setStatus] = useState<string>("");
  const visible = status ? list.items.filter((item) => item.status === status) : list.items;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("list.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        {list.error ? (
          <View className="gap-2">
            <Alert variant="destructive">
              <AlertDescription>{list.error}</AlertDescription>
            </Alert>
            <Button variant="outline" size="sm" className="self-start" onPress={list.retry}>
              {t("common.retry")}
            </Button>
          </View>
        ) : null}
        {!list.error && list.loading && list.items.length === 0 ? (
          <>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </>
        ) : null}
        {!list.error && !(list.loading && list.items.length === 0) && list.items.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("list.empty")}</Text>
        ) : null}
        {list.items.length > 0 ? (
          <View className="flex-row flex-wrap gap-2">
            <Button
              size="sm"
              variant={status === "" ? "default" : "outline"}
              accessibilityState={{ selected: status === "" }}
              onPress={() => setStatus("")}
            >
              {t("list.allStatuses")}
            </Button>
            {STATUS_FILTERS.map((value) => (
              <Button
                key={value}
                size="sm"
                variant={status === value ? "default" : "outline"}
                accessibilityState={{ selected: status === value }}
                onPress={() => setStatus(value)}
              >
                {t(`status.${value}`)}
              </Button>
            ))}
          </View>
        ) : null}
        {visible.length === 0 && list.items.length > 0 ? (
          <Text className="text-sm text-muted-foreground">{t("list.noMatches")}</Text>
        ) : (
          visible.map((dispute) => (
            <Pressable
              key={dispute.id}
              accessibilityRole="button"
              accessibilityLabel={`${formatMinor(dispute.amountMinor, dispute.currency, locale)}, ${t(`status.${dispute.status}`)}, ${t(`reasons.${dispute.reasonCode}`)}, ${new Date(dispute.createdAt).toLocaleDateString()}`}
              onPress={() => list.openDispute(dispute.id)}
              className="min-h-11 gap-1 rounded-lg border border-border p-3 active:bg-accent"
            >
              <View className="flex-row flex-wrap items-center gap-2">
                <Text className="font-medium" style={{ writingDirection: "ltr" }}>
                  {formatMinor(dispute.amountMinor, dispute.currency, locale)}
                </Text>
                <Badge variant="outline">{t(`status.${dispute.status}`)}</Badge>
                <Text className="ms-auto text-xs text-muted-foreground">
                  {new Date(dispute.createdAt).toLocaleDateString()}
                </Text>
              </View>
              <Text className="text-sm text-muted-foreground">
                {t(`reasons.${dispute.reasonCode}`)}
              </Text>
            </Pressable>
          ))
        )}
      </CardContent>
    </Card>
  );
}
