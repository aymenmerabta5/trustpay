import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { EmptyState, LoadingBlock } from "@/features/admin-users/components/admin-ui";
import { formatDisputeAmount, reasonKey, statusKey } from "../model";
import type { AdminDisputesModel } from "../use-admin-disputes";

export function AdminQueueCard({
  queue,
  locale,
  t,
}: {
  queue: AdminDisputesModel["queue"];
  locale: string;
  t: AdminDisputesModel["t"];
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("admin.queueTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        {queue.error ? (
          <View className="items-start gap-2">
            <Text accessibilityRole="alert" className="text-sm text-destructive">
              {queue.error}
            </Text>
            <Button size="sm" variant="outline" onPress={queue.retry}>
              {t("common.retry")}
            </Button>
          </View>
        ) : queue.loading && queue.items.length === 0 ? (
          <LoadingBlock label={t("common.loading")} />
        ) : queue.items.length === 0 ? (
          <EmptyState title={t("admin.empty")} />
        ) : (
          queue.items.map((dispute) => {
            const isSelected = dispute.id === queue.selectedId;
            return (
              <Button
                key={dispute.id}
                variant={isSelected ? "secondary" : "outline"}
                accessibilityState={{ selected: isSelected }}
                className="h-auto min-h-11 justify-start py-2"
                onPress={() => queue.select(dispute.id)}
              >
                <View className="flex-1 flex-row flex-wrap items-center gap-2">
                  <Text className="font-medium">
                    {formatDisputeAmount(dispute.amountMinor, dispute.currency, locale)}
                  </Text>
                  <Badge variant="outline">{t(statusKey(dispute.status))}</Badge>
                  <Text className="text-sm text-muted-foreground">
                    {t(reasonKey(dispute.reasonCode))}
                  </Text>
                </View>
              </Button>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
