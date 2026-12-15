import type * as React from "react";
import { View } from "react-native";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { EmptyState } from "@/features/admin-users/components/admin-ui";
import type { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { formatOverviewAmount, formatOverviewDay } from "../model";
import type { AdminOverview } from "../queries";

type Translate = ReturnType<typeof useAdminNativeT>;

/** Last seven days of volume (with a proportional bar), fees and fraud counts. */
export function TrendPanel({
  data,
  locale,
  t,
}: {
  data: AdminOverview;
  locale: string;
  t: Translate;
}): React.JSX.Element {
  const recent = data.series.slice(-7).reverse();
  const maxVolume = Math.max(...recent.map((point) => point.volumeMinor), 1);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("metrics.trend.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-2">
        {recent.length === 0 ? (
          <EmptyState title={t("metrics.trend.empty")} />
        ) : (
          recent.map((point) => (
            <View key={point.date} className="flex-row flex-wrap items-center gap-2">
              <Text className="w-16 text-xs text-muted-foreground">
                {formatOverviewDay(point.date, locale)}
              </Text>
              <Text className="text-sm font-medium">
                {formatOverviewAmount(point.volumeMinor, data.currency, locale)}
              </Text>
              <Text className="text-xs text-muted-foreground">
                {t("metrics.trend.fees")}:{" "}
                {formatOverviewAmount(point.feesMinor, data.currency, locale)}
              </Text>
              <Text className="text-xs text-muted-foreground">
                {t("metrics.trend.payments")}: {point.payments} · {t("metrics.trend.fraud")}:{" "}
                {point.fraud}
              </Text>
              <View
                accessibilityRole="progressbar"
                accessibilityValue={{ min: 0, max: maxVolume, now: point.volumeMinor }}
                className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted"
              >
                <View
                  className="h-full rounded-full bg-primary"
                  style={{
                    width: `${Math.max(2, Math.round((point.volumeMinor / maxVolume) * 100))}%`,
                  }}
                />
              </View>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}
