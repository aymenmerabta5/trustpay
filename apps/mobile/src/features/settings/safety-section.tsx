import type * as React from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { SafetyEvidence } from "./components/safety-evidence";
import { SafetyLimitFreeze } from "./components/safety-limit-freeze";
import { SafetyTrusted } from "./components/safety-trusted";
import { useSafetyT } from "./use-safety-translations";
import { useSafetySettings } from "./use-safety-settings";

/**
 * Composition container for the safety screen: it owns the workflow hooks and
 * hands typed data plus the translator to the focused views in `components/`.
 */
export function SafetySection(): React.JSX.Element {
  const t = useSafetyT();
  const state = useSafetySettings();

  return (
    <View className="gap-3 rounded-lg border border-border p-4">
      <View className="gap-1">
        <Text className="text-base font-semibold">{t("title")}</Text>
        <Text className="text-xs text-muted-foreground">{t("description")}</Text>
      </View>

      <SafetyLimitFreeze state={state} t={t} />
      <SafetyTrusted state={state} t={t} />
      <SafetyEvidence state={state} t={t} />
    </View>
  );
}
