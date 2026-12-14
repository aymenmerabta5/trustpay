import type * as React from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { onboardingSteps } from "../model";
import type { MarketingTranslator } from "../use-marketing-translations";

export function HowItWorksSection({ t }: { t: MarketingTranslator }): React.JSX.Element {
  return (
    <View className="gap-4 border-t border-border py-8">
      <View className="gap-2">
        <Text accessibilityRole="header" className="text-3xl font-semibold tracking-tight">
          {t("howTitle")}
        </Text>
        <Text className="text-sm leading-6 text-muted-foreground">{t("howDescription")}</Text>
      </View>

      <View className="gap-5">
        {onboardingSteps.map((step, index) => (
          <View key={step.titleKey} className="flex-row items-start gap-3">
            <View className="mt-0.5 size-6 shrink-0 items-center justify-center rounded-full border border-border bg-card">
              <Text className="text-[11px] font-medium text-muted-foreground">{index + 1}</Text>
            </View>
            <View className="min-w-0 flex-1 gap-1">
              <Text className="text-base font-semibold tracking-tight">
                {t(`steps.${step.titleKey}`)}
              </Text>
              <Text className="text-sm leading-6 text-muted-foreground">
                {t(`steps.${step.descriptionKey}`)}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}
