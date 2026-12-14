import type * as React from "react";
import { View } from "react-native";
import { Link } from "expo-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";

export function SignedOutState({ error }: { error?: boolean }): React.JSX.Element {
  const t = useTranslations("dashboard");
  const errorsT = useTranslations("errors");
  return (
    <View className="flex-1 items-center justify-center gap-3 bg-background p-6">
      {error ? (
        <Alert variant="destructive" accessibilityRole="alert" className="w-full max-w-sm">
          <AlertTitle>{errorsT("genericTitle")}</AlertTitle>
          <AlertDescription>{errorsT("genericDescription")}</AlertDescription>
        </Alert>
      ) : null}
      <Text accessibilityRole="header" className="text-xl font-bold">
        {t("unauthenticatedTitle")}
      </Text>
      <Text className="text-center text-sm text-muted-foreground">
        {t("unauthenticatedDescription")}
      </Text>
      <View className="mt-4 w-full max-w-sm gap-2">
        <Link href="/auth/sign-in" asChild>
          <Button>
            <Text>{t("signIn")}</Text>
          </Button>
        </Link>
        <Link href="/auth/sign-up" asChild>
          <Button variant="outline">
            <Text>{t("createAccount")}</Text>
          </Button>
        </Link>
      </View>
    </View>
  );
}
