"use client";
import type * as React from "react";
import { View } from "react-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { formatWalletAmount, formatWalletDate } from "../model";
import type { WalletHold } from "../queries";
import type { WalletTranslator } from "../use-wallet-translations";

export function HoldsCard({
  holds,
  t,
  locale,
}: {
  holds: WalletHold[];
  t: WalletTranslator;
  locale: string;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("holds.title")}</CardTitle>
        <CardDescription>{t("holds.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-2">
        {holds.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("holds.empty")}</Text>
        ) : (
          holds.map((hold) => (
            <View key={hold.id} className="flex-row items-center justify-between gap-2">
              <View className="min-w-0 flex-col">
                <Text className="font-medium">{hold.reason}</Text>
                <Text className="text-sm text-muted-foreground">
                  {formatWalletDate(hold.createdAt, locale)}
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
