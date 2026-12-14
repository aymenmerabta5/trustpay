import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { EmptyState } from "@/features/admin-users/components/admin-ui";
import type { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { formatOverviewAmount, formatOverviewDay } from "../model";
import type { AdminOverview } from "../queries";

type Translate = ReturnType<typeof useAdminNativeT>;

export function CurrencyBookPanel({
  data,
  locale,
  t,
}: {
  data: AdminOverview;
  locale: string;
  t: Translate;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("metrics.currencyBook.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-2">
        {data.currencies.length === 0 ? (
          <EmptyState title={t("metrics.currencyBook.empty")} />
        ) : (
          data.currencies.map((row) => (
            <View key={row.currency} className="gap-1 rounded-md border border-border p-3">
              <View className="flex-row items-center justify-between gap-2">
                <Badge variant="outline">{row.currency}</Badge>
                <Text className="font-semibold">
                  {formatOverviewAmount(row.walletBalanceMinor, row.currency, locale)}
                </Text>
              </View>
              <Text className="text-xs text-muted-foreground">
                {t("metrics.currencyBook.balance")} · {t("metrics.currencyBook.held")}:{" "}
                {formatOverviewAmount(row.heldMinor, row.currency, locale)}
              </Text>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}

export function SystemWalletsPanel({
  data,
  locale,
  t,
}: {
  data: AdminOverview;
  locale: string;
  t: Translate;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("metrics.systemWallets.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-2">
        {data.systemWallets.length === 0 ? (
          <EmptyState title={t("metrics.systemWallets.empty")} />
        ) : (
          data.systemWallets.map((row) => (
            <View
              key={`${row.currency}:${row.systemKind}`}
              className="flex-row items-center justify-between gap-2 rounded-md border border-border p-3"
            >
              <View className="flex-1 gap-0.5">
                <Text className="text-sm font-medium">{row.systemKind}</Text>
                <Text className="text-xs text-muted-foreground">{row.currency}</Text>
              </View>
              <View className="items-end">
                <Text className="font-semibold">
                  {formatOverviewAmount(row.balanceMinor, row.currency, locale)}
                </Text>
                <Text className="text-xs text-muted-foreground">
                  {t("metrics.currencyBook.held")}:{" "}
                  {formatOverviewAmount(row.heldMinor, row.currency, locale)}
                </Text>
              </View>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}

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
                {point.payments} · {point.fraud}
              </Text>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}
