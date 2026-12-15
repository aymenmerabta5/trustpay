import type * as React from "react";
import { Pressable, View } from "react-native";
import { Link, type Href } from "expo-router";
import { BrandWordmark } from "@/components/brand-wordmark";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import type { MarketingTranslator } from "../use-marketing-translations";

function FooterNav({
  title,
  links,
}: {
  title: string;
  links: readonly { href: Href; label: string }[];
}): React.JSX.Element {
  return (
    <View className="min-w-0 flex-1 gap-1">
      <Text className="text-xs font-medium text-muted-foreground">{title}</Text>
      <View>
        {links.map((link) => (
          <Link key={link.label} href={link.href} asChild>
            <Pressable accessibilityRole="link" className="min-h-11 justify-center">
              <Text className="text-sm text-muted-foreground">{link.label}</Text>
            </Pressable>
          </Link>
        ))}
      </View>
    </View>
  );
}

export function MarketingFooter({ t }: { t: MarketingTranslator }): React.JSX.Element {
  const trustpayT = useTranslations("trustpay");
  const productLinks = [
    { href: "/wallet", label: trustpayT("nav.wallet") },
    { href: "/send", label: trustpayT("nav.send") },
    { href: "/request", label: trustpayT("nav.request") },
    { href: "/pay", label: trustpayT("nav.pay") },
    { href: "/merchant", label: trustpayT("nav.merchant") },
  ] as const;
  const accountLinks = [
    { href: "/auth/sign-in", label: t("footerSignIn") },
    { href: "/auth/sign-up", label: t("footerSignUp") },
  ] as const;

  return (
    <View className="gap-6 border-t border-border pb-4 pt-6">
      <View className="gap-1">
        <Link href="/" asChild>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="TrustPay"
            className="min-h-11 justify-center self-start"
          >
            <BrandWordmark />
          </Pressable>
        </Link>
        <Text className="text-sm leading-6 text-muted-foreground">{t("footerTagline")}</Text>
      </View>

      <View className="flex-row gap-8">
        <FooterNav title={t("footerProduct")} links={productLinks} />
        <FooterNav title={t("footerAccount")} links={accountLinks} />
      </View>

      <Text className="border-t border-border pt-4 text-xs leading-5 text-muted-foreground">
        {t("footerDisclaimer")}
      </Text>
    </View>
  );
}
