"use client";
import type * as React from "react";
import { View } from "react-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { formatWalletAmount, formatWalletDate } from "../model";
import type { WalletHold } from "../queries";
import type { WalletTranslator } from "../use-wallet-translations";

export function HoldsCard({
  holds,
  t,
  locale,
  loading,
  error,
}: {
  holds: WalletHold[];
  t: WalletTranslator;
  locale: string;
  loading: boolean;
  error: boolean;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("holds.title")}</CardTitle>
        <CardDescription>{t("holds.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        {loading ? (
          <>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </>
        ) : error && holds.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("wallet.unavailable")}</Text>
        ) : holds.length === 0 ? (
          <View className="gap-1">
            <Text className="text-sm font-medium">{t("holds.empty")}</Text>
            <Text className="text-sm text-muted-foreground">{t("holds.emptyDescription")}</Text>
          </View>
        ) : (
          holds.map((hold, index) => (
            <View
              key={hold.id}
              className={
                index < holds.length - 1
                  ? "flex-row items-center justify-between gap-2 border-b border-border pb-3"
                  : "flex-row items-center justify-between gap-2"
              }
            >
              <View className="min-w-0 flex-1 flex-col">
                <Text className="font-medium" numberOfLines={1}>
                  {hold.reason}
                </Text>
                <Text className="text-sm text-muted-foreground">
                  {formatWalletDate(hold.createdAt, locale)}
                  {hold.expiresAt
                    ? ` · ${t("holds.expires")} ${formatWalletDate(hold.expiresAt, locale)}`
                    : ""}
                </Text>
              </View>
              <Text className="font-medium">
                {formatWalletAmount(hold.amountMinor, hold.currency, locale)}
              </Text>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}
