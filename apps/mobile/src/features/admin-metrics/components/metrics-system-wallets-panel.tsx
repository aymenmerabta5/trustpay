import type * as React from "react";
import { View } from "react-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { EmptyState } from "@/features/admin-users/components/admin-ui";
import type { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { formatOverviewAmount, systemWalletKindKey } from "../model";
import type { AdminOverview } from "../queries";

type Translate = ReturnType<typeof useAdminNativeT>;

/** Non-zero clearing, fee-revenue, escrow and lab system wallet balances. */
export function SystemWalletsPanel({
  data,
  locale,
  t,
}: {
  data: AdminOverview;
  locale: string;
  t: Translate;
}): React.JSX.Element {
  const rows = data.systemWallets.filter(
    (wallet) => wallet.balanceMinor !== 0 || wallet.heldMinor !== 0,
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("metrics.systemWallets.title")}</CardTitle>
        <CardDescription>{t("metrics.systemWallets.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-2">
        {rows.length === 0 ? (
          <EmptyState title={t("metrics.systemWallets.empty")} />
        ) : (
          rows.map((row) => (
            <View
              key={`${row.currency}:${row.systemKind}`}
              className="flex-row items-center justify-between gap-2 rounded-md border border-border p-3"
            >
              <View className="flex-1 gap-0.5">
                <Text className="text-sm font-medium">
                  {t(systemWalletKindKey(row.systemKind))}
                </Text>
                <Text className="text-xs text-muted-foreground">{row.currency}</Text>
              </View>
              <View className="items-end">
                <Text
                  className={
                    row.balanceMinor < 0 ? "font-semibold text-destructive" : "font-semibold"
                  }
                >
                  {formatOverviewAmount(row.balanceMinor, row.currency, locale)}
                </Text>
                {row.heldMinor !== 0 ? (
                  <Text className="text-xs text-muted-foreground">
                    {t("metrics.currencyBook.held")}:{" "}
                    {formatOverviewAmount(row.heldMinor, row.currency, locale)}
                  </Text>
                ) : null}
              </View>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}
