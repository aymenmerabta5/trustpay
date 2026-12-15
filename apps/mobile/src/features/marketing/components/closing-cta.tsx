import type * as React from "react";
import { View } from "react-native";
import { Link } from "expo-router";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { formatMarketingAmount } from "../model";
import type { MarketingTranslator } from "../use-marketing-translations";
import { AmountText } from "./amount-text";

export function ClosingCta({
  t,
  locale,
}: {
  t: MarketingTranslator;
  locale: string;
}): React.JSX.Element {
  return (
    <View className="mb-8 gap-6 rounded-2xl bg-brand p-6">
      <View className="gap-3">
        <Text
          accessibilityRole="header"
          className="text-3xl font-semibold leading-tight tracking-tight text-brand-foreground"
        >
          {t("closingTitle")}
        </Text>
        <Text className="text-sm leading-6 text-brand-foreground">{t("closingDescription")}</Text>
      </View>

      <View className="gap-2.5">
        <Link href="/auth/sign-up" asChild>
          <Button
            className="self-start bg-background active:bg-background/90"
            textClassName="text-foreground"
          >
            <Text>{t("closingCta")}</Text>
          </Button>
        </Link>
        <Text className="text-xs text-brand-foreground">{t("closingNote")}</Text>
      </View>

      <View className="gap-4 rounded-xl bg-card p-5">
        <View className="gap-1">
          <Text className="text-xs font-medium text-muted-foreground">{t("riskLabel")}</Text>
          <AmountText className="text-4xl font-semibold tracking-tight">
            {formatMarketingAmount(0, "DZD", locale)}
          </AmountText>
        </View>
        <View className="gap-2.5 border-t border-border pt-4">
          <View className="flex-row items-center justify-between gap-3">
            <Text className="text-xs text-muted-foreground">{t("riskBalances")}</Text>
            <Text className="text-xs font-medium">{t("riskCurrencies")}</Text>
          </View>
          <View className="flex-row items-center justify-between gap-3">
            <Text className="text-xs text-muted-foreground">{t("riskLedger")}</Text>
            <View className="flex-row items-center gap-1">
              <Text aria-hidden className="text-xs text-brand">
                ✓
              </Text>
              <Text className="text-xs font-medium">{t("riskLedgerValue")}</Text>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}
