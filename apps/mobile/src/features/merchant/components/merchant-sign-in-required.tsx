import type * as React from "react";
import { View } from "react-native";
import { Link } from "expo-router";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import type { MerchantTranslator } from "../use-merchant-translations";

interface MerchantSignInRequiredProps {
  t: MerchantTranslator;
}

/** Signed-out guard for the merchant routes (deep links included). */
export function MerchantSignInRequired({ t }: MerchantSignInRequiredProps): React.JSX.Element {
  return (
    <View className="flex-1 items-center justify-center gap-3 bg-background p-6">
      <Text accessibilityRole="header" className="text-center text-xl font-bold">
        {t("signInRequired")}
      </Text>
      <Text className="text-center text-sm text-muted-foreground">
        {t("signInRequiredDescription")}
      </Text>
      <Link href="/auth/sign-in" asChild>
        <Button className="min-h-11">
          <Text>{t("signIn")}</Text>
        </Button>
      </Link>
    </View>
  );
}
