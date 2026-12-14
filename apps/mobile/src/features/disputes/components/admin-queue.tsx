"use client";

import type * as React from "react";
import { Pressable, View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { formatMinor } from "../models";
import type { AdminDisputesQueueView } from "../models";

export function AdminQueue({
  queue,
  t,
}: {
  queue: AdminDisputesQueueView;
  t: (key: string) => string;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("admin.queueTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-2">
        {queue.error ? (
          <View className="gap-2">
            <Text className="text-sm text-destructive">{queue.error}</Text>
            <Button variant="outline" size="sm" className="self-start" onPress={queue.retry}>
              {t("common.retry")}
            </Button>
          </View>
        ) : queue.loading && queue.items.length === 0 ? (
          <>
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </>
        ) : queue.items.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("admin.empty")}</Text>
        ) : (
          queue.items.map((dispute) => {
            const isSelected = dispute.id === queue.selectedId;
            return (
              <Pressable
                key={dispute.id}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${formatMinor(dispute.amountMinor, dispute.currency)}, ${t(`status.${dispute.status}`)}, ${t(`reasons.${dispute.reasonCode}`)}`}
                onPress={() => queue.select(dispute.id)}
                className={`min-h-11 flex-row flex-wrap items-center gap-2 rounded-lg border p-3 active:bg-accent ${
                  isSelected ? "border-primary bg-accent" : "border-border"
                }`}
              >
                <Text className="font-medium">
                  {formatMinor(dispute.amountMinor, dispute.currency)}
                </Text>
                <Badge variant="outline">{t(`status.${dispute.status}`)}</Badge>
                <Text className="text-sm text-muted-foreground">
                  {t(`reasons.${dispute.reasonCode}`)}
                </Text>
              </Pressable>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
