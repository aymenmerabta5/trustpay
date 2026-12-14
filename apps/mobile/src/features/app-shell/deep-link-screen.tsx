import * as React from "react";
import { ActivityIndicator, View } from "react-native";
import { useTranslations } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import type { TrustpayDeepLinkKind } from "./deep-link-model";
import { useDeepLink } from "./use-deep-link";

/**
 * Wave 1 deep-link shells for `trustpay://pay/<token>` and
 * `trustpay://request/<token>`. The screen parses/validates the token and
 * shows an "opening…" placeholder; A05 (pay, Wave 2) and A04 (request)
 * replace these wrappers with their real feature screens by pointing their
 * `app/<route>` files at their own screens — no other shell change needed
 * beyond the integrator keeping their route file over this one.
 */
function DeepLinkShellScreen({ kind }: { kind: TrustpayDeepLinkKind }): React.JSX.Element {
  const t = useTranslations("appShell");
  const { token, goToDashboard } = useDeepLink(kind);

  if (token === null) {
    return (
      <View className="flex-1 items-center justify-center gap-4 bg-background p-6">
        <Text className="text-xl font-bold">{t("deepLink.invalidTitle")}</Text>
        <Text className="text-center text-sm text-muted-foreground">
          {t("deepLink.invalidDescription")}
        </Text>
        <Button onPress={goToDashboard} accessibilityLabel={t("deepLink.continueToDashboard")}>
          <Text>{t("deepLink.continueToDashboard")}</Text>
        </Button>
      </View>
    );
  }

  return (
    <View className="flex-1 items-center justify-center gap-4 bg-background p-6">
      <Text className="text-xl font-bold">
        {kind === "pay" ? t("deepLink.payTitle") : t("deepLink.requestTitle")}
      </Text>
      <ActivityIndicator
        accessibilityLabel={
          kind === "pay" ? t("deepLink.payOpening") : t("deepLink.requestOpening")
        }
      />
      <Text className="text-sm text-muted-foreground">{t("deepLink.tokenLabel")}</Text>
      <Text accessibilityLabel={t("deepLink.tokenLabel")}>{token}</Text>
      <Text className="text-center text-xs text-muted-foreground">{t("deepLink.shellNote")}</Text>
    </View>
  );
}

export function PayDeepLinkScreen(): React.JSX.Element {
  return <DeepLinkShellScreen kind="pay" />;
}

export function RequestDeepLinkScreen(): React.JSX.Element {
  return <DeepLinkShellScreen kind="request" />;
}
