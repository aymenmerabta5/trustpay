"use client";
import type * as React from "react";
import { View } from "react-native";
import { Link } from "expo-router";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import type { WalletTranslator } from "../use-wallet-translations";

/** Signed-out gate shared by the wallet, transactions and detail screens. */
export function SignInRequired({ t }: { t: WalletTranslator }): React.JSX.Element {
  return (
    <View className="flex-1 items-center justify-center gap-3 bg-background p-6">
      <Text accessibilityRole="header" className="text-center text-2xl font-bold">
        {t("wallet.signInRequired")}
      </Text>
      <Text className="max-w-sm text-center text-sm text-muted-foreground">
        {t("wallet.signInRequiredDescription")}
      </Text>
      <View className="mt-3 w-full max-w-xs gap-2">
        <Link href="/auth/sign-in" asChild>
          <Button>{t("wallet.signIn")}</Button>
        </Link>
        <Link href="/auth/sign-up" asChild>
          <Button variant="outline">{t("wallet.createAccount")}</Button>
        </Link>
      </View>
    </View>
  );
}
