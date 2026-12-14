import type * as React from "react";
import { Pressable, View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { formatWalletAmount } from "@/features/wallet/model";
import type { WalletSummary } from "@/features/wallet/queries";
import type { DashboardTranslator } from "../use-dashboard-translations";

export function BalancesSection({
  summary,
  pending,
  error,
  locale,
  t,
  onManage,
  onRetry,
}: {
  summary: WalletSummary | undefined;
  pending: boolean;
  error: boolean;
  locale: string;
  t: DashboardTranslator;
  onManage(): void;
  onRetry(): void;
}): React.JSX.Element {
  const walletT = useTranslations("wallet");
  const dashboardT = useTranslations("dashboard");
  const commonT = useTranslations("common");
  const wallets = summary?.wallets ?? [];

  return (
    <View className="gap-3">
      <View className="flex-row items-start justify-between gap-2">
        <View className="min-w-0 flex-1 gap-1">
          <Text accessibilityRole="header" className="text-lg font-semibold">
            {walletT("balances")}
          </Text>
          <Text className="text-sm text-muted-foreground">{t("balances.description")}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={onManage}
          className="min-h-11 justify-center rounded-md px-2"
        >
          <Text className="text-sm font-medium text-primary">{dashboardT("openWallet")}</Text>
        </Pressable>
      </View>

      {pending ? (
        <>
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </>
      ) : error && !summary ? (
        <Card>
          <View className="gap-3 px-5">
            <Text className="text-sm font-medium">{walletT("unavailable")}</Text>
            <Text className="text-sm text-muted-foreground">
              {walletT("unavailableDescription")}
            </Text>
            <Button variant="outline" size="sm" className="self-start" onPress={onRetry}>
              <Text>{commonT("retry")}</Text>
            </Button>
          </View>
        </Card>
      ) : wallets.length === 0 ? (
        <Card>
          <View className="gap-1 px-5">
            <Text className="text-sm font-medium">{walletT("noWallets")}</Text>
            <Text className="text-sm text-muted-foreground">{walletT("noWalletsDescription")}</Text>
          </View>
        </Card>
      ) : (
        wallets.map((wallet) => (
          <Card key={wallet.walletId} className="gap-4 py-4">
            <View className="flex-row items-center justify-between gap-2 px-5">
              <Badge variant="outline">
                <Text className="font-mono">{wallet.currency}</Text>
              </Badge>
              <Badge variant="secondary">
                <Text>{wallet.status}</Text>
              </Badge>
            </View>
            <View className="gap-1 px-5">
              <Text className="text-xs font-medium uppercase text-muted-foreground">
                {walletT("available")}
              </Text>
              <Text className="text-2xl font-semibold">
                {formatWalletAmount(wallet.availableMinor, wallet.currency, locale)}
              </Text>
            </View>
            <View className="flex-row items-center justify-between gap-2 border-t border-border px-5 pt-3">
              <Text className="text-xs text-muted-foreground">{walletT("held")}</Text>
              <Text className="text-xs">
                {formatWalletAmount(wallet.heldMinor, wallet.currency, locale)}
              </Text>
            </View>
          </Card>
        ))
      )}
    </View>
  );
}
