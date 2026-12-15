import type * as React from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { trustItems } from "../model";
import type { MarketingTranslator } from "../use-marketing-translations";

const rows = [trustItems.slice(0, 2), trustItems.slice(2)] as const;

export function TrustStrip({ t }: { t: MarketingTranslator }): React.JSX.Element {
  return (
    <View accessibilityLabel={t("trust.balancesTitle")} className="border-y border-border py-5">
      <View className="gap-4">
        {rows.map((row) => (
          <View key={row[0].titleKey} className="flex-row gap-4">
            {row.map((item) => (
              <View key={item.titleKey} className="min-w-0 flex-1 gap-0.5">
                <Text className="text-sm font-medium">{t(`trust.${item.titleKey}`)}</Text>
                <Text className="text-xs leading-5 text-muted-foreground">
                  {t(`trust.${item.descriptionKey}`)}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}
