import type * as React from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import type { MarketingTranslator } from "../use-marketing-translations";
import {
  DisputesVisual,
  LinkVisual,
  MerchantVisual,
  SendVisual,
  WalletLedgerVisual,
} from "./feature-visuals";

function FeatureCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <View className="gap-3 rounded-xl border border-border bg-card p-4">
      <Text className="text-lg font-semibold tracking-tight">{title}</Text>
      <Text className="text-sm leading-6 text-muted-foreground">{description}</Text>
      {children}
    </View>
  );
}

export function FeaturesSection({
  t,
  locale,
}: {
  t: MarketingTranslator;
  locale: string;
}): React.JSX.Element {
  return (
    <View className="gap-4 py-8">
      <View className="gap-2">
        <Text accessibilityRole="header" className="text-3xl font-semibold tracking-tight">
          {t("featuresTitle")}
        </Text>
        <Text className="text-sm leading-6 text-muted-foreground">{t("featuresDescription")}</Text>
      </View>

      <View className="gap-3">
        <FeatureCard title={t("walletTitle")} description={t("walletDescription")}>
          <WalletLedgerVisual t={t} locale={locale} />
        </FeatureCard>
        <FeatureCard title={t("sendTitle")} description={t("sendDescription")}>
          <SendVisual locale={locale} />
        </FeatureCard>
        <FeatureCard title={t("features.linksTitle")} description={t("features.linksDescription")}>
          <LinkVisual t={t} locale={locale} />
        </FeatureCard>
        <FeatureCard
          title={t("features.merchantTitle")}
          description={t("features.merchantDescription")}
        >
          <MerchantVisual t={t} locale={locale} />
        </FeatureCard>
        <FeatureCard title={t("securityTitle")} description={t("securityDescription")}>
          <DisputesVisual t={t} />
        </FeatureCard>
      </View>

      <View className="gap-1 border-t border-border pt-4">
        <Text className="text-sm font-medium">{t("alsoTitle")}</Text>
        <Text className="text-sm leading-6 text-muted-foreground">{t("alsoBody")}</Text>
      </View>
    </View>
  );
}
