"use client";
import type * as React from "react";
import { View } from "react-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { formatMerchantAmount, formatMerchantDate } from "../model";
import type { Payout } from "../queries";
import type { MerchantTranslator } from "../use-merchant-translations";

interface MerchantPayoutsCardProps {
  payouts: Payout[];
  t: MerchantTranslator;
  locale: string;
}

export function MerchantPayoutsCard({
  payouts,
  t,
  locale,
}: MerchantPayoutsCardProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("payouts.title")}</CardTitle>
        <CardDescription>{t("payouts.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        {payouts.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("payouts.empty")}</Text>
        ) : (
          payouts.map((payout) => (
            <View
              key={payout.id}
              className="flex-row items-center justify-between gap-2 border-b py-2 last:border-b-0"
            >
              <Text className="text-sm text-muted-foreground">
                {formatMerchantDate(payout.createdAt, locale)}
              </Text>
              <Text className="font-medium">
                {formatMerchantAmount(payout.netMinor, payout.currency, locale)}
              </Text>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}
