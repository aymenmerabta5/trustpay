import type * as React from "react";
import { Pressable, View } from "react-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { useTranslations } from "@/lib/i18n";
import { formatWalletAmount, formatWalletDate } from "@/features/wallet/model";
import type { HistoryEntry } from "@/features/wallet/queries";
import { entryKindKey, prettyKind } from "../model";
import type { DashboardTranslator } from "../use-dashboard-translations";

export function RecentActivityCard({
  entries,
  pending,
  error,
  locale,
  t,
  onOpen,
  onViewAll,
}: {
  entries: HistoryEntry[];
  pending: boolean;
  error: boolean;
  locale: string;
  t: DashboardTranslator;
  onOpen(transactionId: string): void;
  onViewAll(): void;
}): React.JSX.Element {
  const walletT = useTranslations("wallet");
  const transactionsT = useTranslations("transactions");
  const kindsT = useTranslations("kinds");

  return (
    <Card>
      <CardHeader>
        <View className="flex-row items-start justify-between gap-2">
          <View className="min-w-0 flex-1 gap-1">
            <CardTitle>{walletT("recentActivity")}</CardTitle>
            <CardDescription>{walletT("recentActivityDescription")}</CardDescription>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={onViewAll}
            className="min-h-11 justify-center rounded-md px-2"
          >
            <Text className="text-sm font-medium text-primary">{t("recent.viewAll")}</Text>
          </Pressable>
        </View>
      </CardHeader>
      <CardContent>
        {pending ? (
          <View className="gap-3">
            {[0, 1, 2, 3].map((index) => (
              <Skeleton key={index} className="h-12 w-full" />
            ))}
          </View>
        ) : error ? (
          <Text className="py-4 text-sm text-muted-foreground">{transactionsT("unavailable")}</Text>
        ) : entries.length === 0 ? (
          <View className="items-center gap-1 py-6">
            <Text className="text-sm font-medium">{walletT("noActivity")}</Text>
            <Text className="text-center text-sm text-muted-foreground">
              {walletT("noActivityDescription")}
            </Text>
          </View>
        ) : (
          entries.map((entry) => {
            const inflow = entry.amountMinor > 0;
            const kindKey = entryKindKey(entry.kind);
            const label = kindKey ? kindsT(kindKey) : prettyKind(entry.kind);
            const amount = `${inflow ? "+" : "−"}${formatWalletAmount(
              Math.abs(entry.amountMinor),
              entry.currency,
              locale,
            )}`;
            const date = formatWalletDate(entry.createdAt, locale);
            return (
              <Pressable
                key={entry.id}
                accessibilityRole="button"
                accessibilityLabel={`${label}, ${date}, ${amount}`}
                onPress={() => onOpen(entry.transactionId)}
                className="min-h-11 flex-row items-center gap-3 border-b border-border py-3 last:border-0"
              >
                <View
                  className={cn(
                    "size-9 items-center justify-center rounded-lg",
                    inflow ? "bg-success/10" : "bg-muted",
                  )}
                >
                  <Text
                    className={cn(
                      "text-sm font-semibold",
                      inflow ? "text-success" : "text-muted-foreground",
                    )}
                  >
                    {inflow ? "+" : "−"}
                  </Text>
                </View>
                <View className="min-w-0 flex-1">
                  <Text numberOfLines={1} className="text-sm font-medium">
                    {label}
                  </Text>
                  <Text className="text-xs text-muted-foreground">{date}</Text>
                </View>
                <Text
                  className={cn(
                    "text-sm font-semibold",
                    inflow ? "text-success" : "text-foreground",
                  )}
                >
                  {amount}
                </Text>
              </Pressable>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
