import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { LoadingBlock } from "@/features/admin-users/components/admin-ui";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import type { useFraudAnalyticsQuery } from "../queries";

function formatDay(date: string, locale: string): string {
  const parsed = new Date(`${date}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(parsed);
}

export function FraudAnalytics({
  t,
  locale,
  analytics,
}: {
  t: AdminNativeTranslate;
  locale: string;
  analytics: ReturnType<typeof useFraudAnalyticsQuery>;
}): React.JSX.Element {
  const data = analytics.data;
  const totals = data?.totals;
  const stats = [
    { key: "evaluations", value: totals?.total ?? 0 },
    { key: "blocked", value: totals?.block ?? 0 },
    { key: "held", value: totals?.hold ?? 0 },
    { key: "pendingReview", value: totals?.pendingReview ?? 0 },
  ] as const;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("fraud.analytics.title")}</CardTitle>
        <CardDescription>{t("fraud.analytics.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        {analytics.isPending ? (
          <LoadingBlock label={t("common.loading")} />
        ) : analytics.error ? (
          <View className="items-start gap-2">
            <Text accessibilityRole="alert" className="text-sm text-destructive">
              {t("fraud.errorTitle")}
            </Text>
            <Button
              size="sm"
              variant="outline"
              disabled={analytics.isFetching}
              onPress={() => void analytics.refetch()}
            >
              {t("common.retry")}
            </Button>
          </View>
        ) : (
          <>
            <View className="flex-row flex-wrap gap-2">
              {stats.map((stat) => (
                <View
                  key={stat.key}
                  className="min-w-[45%] flex-1 gap-1 rounded-lg border border-border bg-muted/30 p-3"
                >
                  <Text className="text-xs text-muted-foreground">
                    {t(`fraud.analytics.${stat.key}`)}
                  </Text>
                  <Text className="text-lg font-semibold">{stat.value}</Text>
                </View>
              ))}
            </View>
            {(totals?.total ?? 0) === 0 ? (
              <Text className="text-sm text-muted-foreground">{t("fraud.analytics.empty")}</Text>
            ) : (
              <View className="gap-1">
                <Text className="text-xs uppercase text-muted-foreground">
                  {t("fraud.analytics.trendTitle")}
                </Text>
                {(data?.series ?? [])
                  .slice(-7)
                  .reverse()
                  .map((point) => (
                    <View key={point.date} className="flex-row flex-wrap items-center gap-2">
                      <Text className="w-16 text-xs text-muted-foreground">
                        {formatDay(point.date, locale)}
                      </Text>
                      <Text className="text-xs">
                        {t("fraud.decisions.allow")} {point.allow} ·{" "}
                        {t("fraud.decisions.challenge")} {point.challenge} ·{" "}
                        {t("fraud.decisions.hold")} {point.hold} · {t("fraud.decisions.block")}{" "}
                        {point.block}
                      </Text>
                    </View>
                  ))}
              </View>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
