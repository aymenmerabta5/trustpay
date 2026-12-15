import type * as React from "react";
import { ActivityIndicator, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";

export type AdminGuardStateKind = "loading" | "error" | "forbidden";

/**
 * Pre-console states for the admin route: identity bootstrapping, application
 * lookup failure, and authenticated-but-not-admin access.
 */
export function AdminGuardState({
  state,
  onRetry,
}: {
  state: AdminGuardStateKind;
  onRetry?: () => void;
}): React.JSX.Element {
  const t = useTranslations("adminUsers");
  const common = useTranslations("common");

  if (state === "loading") {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator accessibilityLabel={common("loading")} />
      </View>
    );
  }

  if (state === "error") {
    return (
      <View className="flex-1 items-center justify-center gap-3 bg-background p-6">
        <Text accessibilityRole="alert" className="text-center text-sm text-destructive">
          {common("error")}
        </Text>
        {onRetry ? <Button onPress={onRetry}>{common("retry")}</Button> : null}
      </View>
    );
  }

  return (
    <View className="flex-1 items-center justify-center gap-3 bg-background p-6">
      <Text accessibilityRole="header" className="text-2xl font-bold">
        {t("native.accessRequired")}
      </Text>
      <Text className="text-center text-sm text-muted-foreground">
        {t("native.accessDescription")}
      </Text>
    </View>
  );
}
