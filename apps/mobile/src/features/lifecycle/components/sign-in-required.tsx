"use client";

import type * as React from "react";
import { View } from "react-native";
import { Link } from "expo-router";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";

/** Signed-out state for the recurring/refunds surface. */
export function SignInRequired({ t }: { t: (key: string) => string }): React.JSX.Element {
  return (
    <View className="flex-1 items-center justify-center gap-3 bg-background p-6">
      <Text accessibilityRole="header" className="text-center text-2xl font-bold">
        {t("auth.signInRequired")}
      </Text>
      <Text className="text-center text-sm text-muted-foreground">
        {t("auth.signInDescription")}
      </Text>
      <Link href="/auth/sign-in" asChild>
        <Button>
          <Text>{t("auth.signIn")}</Text>
        </Button>
      </Link>
    </View>
  );
}
