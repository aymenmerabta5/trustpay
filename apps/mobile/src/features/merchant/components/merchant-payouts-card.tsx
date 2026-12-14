import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { formatMerchantAmount, formatMerchantDate } from "../model";
import type { Payout } from "../queries";
import type { MerchantPayoutsModel } from "../use-merchant-payouts";
import type { MerchantTranslator } from "../use-merchant-translations";

interface MerchantPayoutsCardProps {
  payouts: Payout[];
  model: MerchantPayoutsModel;
  t: MerchantTranslator;
  locale: string;
}

export function MerchantPayoutsCard({
  payouts,
  model,
  t,
  locale,
}: MerchantPayoutsCardProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1 gap-1">
            <CardTitle>{t("payouts.title")}</CardTitle>
            <CardDescription>{t("payouts.description")}</CardDescription>
          </View>
          <Button size="sm" disabled={model.pending} onPress={() => model.setPayoutOpen(true)}>
            <Text>{t("payouts.payoutNow")}</Text>
          </Button>
        </View>
      </CardHeader>
      <CardContent className="gap-3">
        {payouts.length === 0 ? (
          <View className="gap-1">
            <Text className="font-medium">{t("payouts.empty")}</Text>
            <Text className="text-sm text-muted-foreground">{t("payouts.emptyDescription")}</Text>
          </View>
        ) : (
          payouts.map((payout) => (
            <View
              key={payout.id}
              className="flex-row items-center justify-between gap-2 border-b border-border py-2 last:border-b-0"
            >
              <View className="flex-1 gap-0.5">
                <Text className="text-sm text-muted-foreground">
                  {formatMerchantDate(payout.createdAt, locale)}
                </Text>
              </View>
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
