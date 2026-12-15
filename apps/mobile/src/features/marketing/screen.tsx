import type * as React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Link } from "expo-router";
import { BrandWordmark } from "@/components/brand-wordmark";
import { Text } from "@/components/ui/text";
import { LocaleSwitcher, usePlatformI18n, useTranslations } from "@/lib/i18n";
import { ClosingCta } from "./components/closing-cta";
import { FeaturesSection } from "./components/features-section";
import { HeroSection } from "./components/hero-section";
import { HowItWorksSection } from "./components/how-it-works-section";
import { MarketingFooter } from "./components/marketing-footer";
import { TrustStrip } from "./components/trust-strip";
import { useMarketingAccount } from "./queries";
import { useMarketingTranslations } from "./use-marketing-translations";
import { useMarketingScroll } from "./use-marketing-scroll";

export function MarketingScreen(): React.JSX.Element {
  const t = useMarketingTranslations();
  const navigationT = useTranslations("navigation");
  const { locale } = usePlatformI18n();
  const account = useMarketingAccount();
  const { insets, scrollRef, scrollToHowItWorks, captureHowItWorksOffset } = useMarketingScroll();

  return (
    <ScrollView
      ref={scrollRef}
      className="flex-1 bg-background"
      contentContainerStyle={{
        paddingTop: insets.top,
        paddingBottom: Math.max(insets.bottom, 24),
      }}
      showsVerticalScrollIndicator={false}
    >
      <View className="w-full max-w-xl self-center px-5">
        <View className="flex-row items-center justify-between gap-3 pb-2 pt-3">
          <BrandWordmark />
          <View className="flex-row items-center gap-1">
            {account.pending ? null : (
              <Link href={account.signedIn ? "/dashboard" : "/auth/sign-in"} asChild>
                <Pressable accessibilityRole="link" className="min-h-11 justify-center px-2">
                  <Text className="text-sm font-medium text-primary">
                    {account.signedIn ? navigationT("dashboard") : t("footerSignIn")}
                  </Text>
                </Pressable>
              </Link>
            )}
            <LocaleSwitcher />
          </View>
        </View>

        <HeroSection t={t} locale={locale} onHowItWorks={scrollToHowItWorks} />
        <TrustStrip t={t} />
        <FeaturesSection t={t} locale={locale} />

        <View onLayout={captureHowItWorksOffset}>
          <HowItWorksSection t={t} />
        </View>

        <ClosingCta t={t} locale={locale} />
        <MarketingFooter t={t} />
      </View>
    </ScrollView>
  );
}
