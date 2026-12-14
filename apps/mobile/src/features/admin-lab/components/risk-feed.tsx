import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { EmptyState } from "@/features/admin-users/components/admin-ui";
import { formatLabDate } from "../model";
import type { LabRunEvent } from "../types";
import type { AttackLabModel } from "../use-attack-lab";

type T = AttackLabModel["t"];

export function RiskFeed({
  events,
  locale,
  t,
}: {
  events: readonly LabRunEvent[];
  locale: string;
  t: T;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("lab.riskFeedTitle")}</CardTitle>
        <CardDescription>{t("lab.riskFeedDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-2">
        {events.length === 0 ? (
          <EmptyState
            title={t("lab.noRiskEventsTitle")}
            description={t("lab.noRiskEventsDescription")}
          />
        ) : (
          events.map((event) => (
            <View key={event.id} className="gap-1 rounded-md border border-border px-3 py-2">
              <View className="flex-row flex-wrap items-center gap-2">
                <Badge variant="outline">{String(event.meta["ruleCode"] ?? "")}</Badge>
                <Text className="text-xs text-muted-foreground">
                  {formatLabDate(event.createdAt, locale)}
                </Text>
              </View>
              <Text className="text-sm">{event.message}</Text>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}
