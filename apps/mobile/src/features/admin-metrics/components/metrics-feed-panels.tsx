import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { EmptyState } from "@/features/admin-users/components/admin-ui";
import type { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import {
  decisionVariant,
  formatOverviewAmount,
  formatOverviewTime,
  prettyAction,
  riskDecisionLabelKey,
  shortId,
} from "../model";
import type { AdminOverview } from "../queries";

type Translate = ReturnType<typeof useAdminNativeT>;

export function OperationsFeed({
  data,
  locale,
  t,
  onOpenFraud,
}: {
  data: AdminOverview;
  locale: string;
  t: Translate;
  onOpenFraud?: () => void;
}): React.JSX.Element {
  return (
    <View className="gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("metrics.feed.riskTitle")}</CardTitle>
          <CardDescription>{t("metrics.feed.riskDescription")}</CardDescription>
          {onOpenFraud ? (
            <Button size="sm" variant="outline" className="self-start" onPress={onOpenFraud}>
              {t("metrics.feed.viewFraud")}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="gap-2">
          {data.recentRiskEvents.length === 0 ? (
            <EmptyState title={t("metrics.feed.empty")} />
          ) : (
            data.recentRiskEvents.map((event) => (
              <View key={event.id} className="gap-1 rounded-md border border-border p-3">
                <View className="flex-row flex-wrap items-center gap-2">
                  <Badge variant={decisionVariant(event.decision)}>
                    {t(riskDecisionLabelKey(event.decision))}
                  </Badge>
                  <Text className="text-xs text-muted-foreground">
                    {t("metrics.feed.score", { score: event.score })}
                  </Text>
                  <Text className="ms-auto text-xs text-muted-foreground">
                    {formatOverviewTime(event.createdAt, locale)}
                  </Text>
                </View>
                <Text className="text-sm font-medium">
                  {event.userLabel ?? t("metrics.feed.guest")}
                </Text>
                <Text className="text-xs text-muted-foreground">
                  {event.reason ?? `${event.subjectType} · ${shortId(event.subjectId ?? event.id)}`}
                </Text>
              </View>
            ))
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("metrics.feed.auditTitle")}</CardTitle>
          <CardDescription>{t("metrics.feed.auditDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="gap-2">
          {data.recentAudit.length === 0 ? (
            <EmptyState title={t("metrics.feed.empty")} />
          ) : (
            data.recentAudit.map((entry) => (
              <View key={entry.id} className="gap-1 rounded-md border border-border p-3">
                <Text className="text-sm font-medium">{prettyAction(entry.action)}</Text>
                <Text className="text-xs text-muted-foreground">
                  {entry.entityType} · {shortId(entry.entityId ?? entry.id)}
                  {entry.actorLabel ? ` · ${t("metrics.feed.by", { name: entry.actorLabel })}` : ""}
                </Text>
                <View className="flex-row flex-wrap items-center gap-2">
                  <Text className="text-xs text-muted-foreground">
                    {formatOverviewTime(entry.createdAt, locale)}
                  </Text>
                  {entry.currency && entry.amountMinor !== null ? (
                    <Text className="text-xs font-medium">
                      {formatOverviewAmount(entry.amountMinor, entry.currency, locale)}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))
          )}
        </CardContent>
      </Card>
    </View>
  );
}
