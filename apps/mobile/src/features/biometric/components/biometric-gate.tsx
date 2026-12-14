import type * as React from "react";
import { View } from "react-native";
import { useTranslations } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import type { BiometricGateState } from "../use-biometric-gate";

/**
 * Focused gate view. Renders `children` untouched when unlocked/pass-through;
 * otherwise shows the unlock screen. On devices without a usable biometric
 * (Wave 1: everywhere, pending `expo-local-authentication`) this is the
 * graceful fallback screen — one tap continues into the signed-in session.
 */
export function BiometricGate({
  gate,
  children,
}: {
  gate: BiometricGateState;
  children: React.ReactNode;
}): React.JSX.Element {
  const t = useTranslations("biometric");

  if (!gate.locked) return <>{children}</>;

  const isAvailable = gate.availability === "available";
  return (
    <View className="flex-1 items-center justify-center gap-4 bg-background p-6">
      <Text className="text-2xl font-bold">{t("title")}</Text>
      <Text className="text-center text-sm text-muted-foreground">
        {isAvailable ? t("description") : t("unavailableDescription")}
      </Text>
      <Button
        onPress={isAvailable ? gate.unlock : gate.continueWithFallback}
        accessibilityLabel={isAvailable ? t("unlock") : t("continue")}
      >
        <Text>{isAvailable ? t("unlock") : t("continue")}</Text>
      </Button>
      <Text className="text-xs text-muted-foreground">{t("fallbackNote")}</Text>
    </View>
  );
}
