import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { EmptyState } from "@/features/admin-users/components/admin-ui";
import type { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { formatOverviewAmount } from "../model";
import type { AdminOverview } from "../queries";

type Translate = ReturnType<typeof useAdminNativeT>;

/** Per-currency volume, fees, wallet float and held balances. */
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
        <CardDescription>{t("metrics.currencyBook.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-2">
        {data.currencies.length === 0 ? (
          <EmptyState title={t("metrics.currencyBook.empty")} />
        ) : (
          data.currencies.map((row) => (
            <View
              key={row.currency}
              className={
                row.currency === data.currency
                  ? "gap-1 rounded-md border border-primary bg-muted/30 p-3"
                  : "gap-1 rounded-md border border-border p-3"
              }
            >
              <View className="flex-row items-center justify-between gap-2">
                <Badge variant={row.currency === data.currency ? "default" : "outline"}>
                  {row.currency}
                </Badge>
                <Text className="font-semibold">
                  {formatOverviewAmount(row.walletBalanceMinor, row.currency, locale)}
                </Text>
              </View>
              <Text className="text-xs text-muted-foreground">
                {t("metrics.currencyBook.balance")} · {t("metrics.currencyBook.held")}:{" "}
                {formatOverviewAmount(row.heldMinor, row.currency, locale)}
              </Text>
              <Text className="text-xs text-muted-foreground">
                {t("metrics.currencyBook.volume")}:{" "}
                {formatOverviewAmount(row.volumeMinor, row.currency, locale)} ·{" "}
                {t("metrics.currencyBook.fees")}:{" "}
                {formatOverviewAmount(row.feesMinor, row.currency, locale)}
              </Text>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}
