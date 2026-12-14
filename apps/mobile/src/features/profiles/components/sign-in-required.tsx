"use client";
import { View } from "react-native";
import { Link } from "expo-router";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import { createProfilesTranslate } from "../model";

export function SignInRequired(): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  return (
    <View className="flex-1 items-center justify-center gap-3 bg-background p-6">
      <Text accessibilityRole="header" className="text-center text-2xl font-bold">
        {t("signInRequired")}
      </Text>
      <Link href="/auth/sign-in" asChild>
        <Button>
          <Text>{t("signIn")}</Text>
        </Button>
      </Link>
    </View>
  );
}
