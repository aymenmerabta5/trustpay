import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import type { useTranslations } from "@/lib/i18n";
import {
  formatDisputeAmount,
  formatDisputeDate,
  reasonKey,
  resolutionKey,
  statusKey,
} from "../model";
import type { DisputeItem } from "../types";

type Translate = ReturnType<typeof useTranslations<"disputes">>;

/** Selected dispute snapshot: amount, status, parties, dates and resolution. */
export function AdminDisputeSummaryCard({
  item,
  locale,
  t,
  canEscalate,
  pending,
  onEscalate,
}: {
  item: DisputeItem;
  locale: string;
  t: Translate;
  canEscalate: boolean;
  pending: boolean;
  onEscalate: () => void;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{formatDisputeAmount(item.amountMinor, item.currency, locale)}</CardTitle>
        <CardDescription>{t(statusKey(item.status))}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        <View className="flex-row flex-wrap gap-2">
          <Badge variant="outline">{t(reasonKey(item.reasonCode))}</Badge>
          {item.resolution ? (
            <Badge variant="secondary">{t(resolutionKey(item.resolution))}</Badge>
          ) : null}
        </View>
        <View className="gap-1.5">
          <View className="flex-row items-start justify-between gap-3">
            <Text className="text-sm text-muted-foreground">{t("admin.openedBy")}</Text>
            <Text selectable className="flex-1 text-end text-xs">
              {item.openedByUserId}
            </Text>
          </View>
          <View className="flex-row items-start justify-between gap-3">
            <Text className="text-sm text-muted-foreground">{t("detail.openedAt")}</Text>
            <Text className="flex-1 text-end text-sm">
              {formatDisputeDate(item.createdAt, locale)}
            </Text>
          </View>
          {item.dueAt ? (
            <View className="flex-row items-start justify-between gap-3">
              <Text className="text-sm text-muted-foreground">{t("detail.dueAt")}</Text>
              <Text className="flex-1 text-end text-sm">
                {formatDisputeDate(item.dueAt, locale)}
              </Text>
            </View>
          ) : null}
          {item.resolutionNote ? (
            <View className="gap-0.5">
              <Text className="text-sm text-muted-foreground">{t("detail.resolutionNote")}</Text>
              <Text className="text-sm">{item.resolutionNote}</Text>
            </View>
          ) : null}
        </View>
        <Text className="text-xs text-muted-foreground">{t("detail.freezeNote")}</Text>
        {canEscalate ? (
          <Button variant="outline" disabled={pending} onPress={onEscalate}>
            {t("detail.escalate")}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
