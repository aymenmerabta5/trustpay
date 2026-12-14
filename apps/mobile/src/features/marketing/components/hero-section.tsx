import type * as React from "react";
import { View } from "react-native";
import { Link } from "expo-router";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import type { MarketingTranslator } from "../use-marketing-translations";
import { WalletPreviewCard } from "./wallet-preview-card";

export function HeroSection({
  t,
  locale,
  onHowItWorks,
}: {
  t: MarketingTranslator;
  locale: string;
  onHowItWorks: () => void;
}): React.JSX.Element {
  return (
    <View className="gap-5 pb-8 pt-6">
      <View className="flex-row items-center gap-2 self-start rounded-full border border-brand/20 bg-brand-soft px-3 py-1">
        <View aria-hidden className="size-1.5 rounded-full bg-brand" />
        <Text className="text-xs font-medium text-brand">{t("heroEyebrow")}</Text>
      </View>

      <Text
        accessibilityRole="header"
        className="text-4xl font-semibold leading-tight tracking-tight text-foreground"
      >
        {t("heroTitle")}
        {"\n"}
        <Text className="text-4xl font-semibold leading-tight tracking-tight text-primary">
          {t("heroTitleAccent")}
        </Text>
      </Text>

      <Text className="text-base leading-7 text-muted-foreground">{t("heroDescription")}</Text>

      <View className="flex-row flex-wrap gap-3">
        <Link href="/auth/sign-up" asChild>
          <Button>
            <Text>{t("heroPrimaryCta")}</Text>
          </Button>
        </Link>
        <Button variant="outline" onPress={onHowItWorks}>
          <Text>{t("home.howItWorksCta")}</Text>
        </Button>
      </View>

      <View className="flex-row items-center gap-1.5">
        <Text aria-hidden className="text-xs font-semibold text-brand">
          ✓
        </Text>
        <Text className="flex-1 text-xs text-muted-foreground">{t("heroNote")}</Text>
      </View>

      <View className="pt-2">
        <WalletPreviewCard t={t} locale={locale} />
      </View>
    </View>
  );
}
