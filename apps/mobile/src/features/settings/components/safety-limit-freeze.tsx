import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import { formatSafetyAmount } from "../model";
import type { SafetyTranslate } from "../use-safety-translations";
import type { SafetySettings } from "../use-safety-settings";

/** Remaining daily limit and the freeze-account confirmation. */
export function SafetyLimitFreeze({
  state,
  t,
}: {
  state: SafetySettings;
  t: SafetyTranslate;
}): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const limit = state.overview?.dailyLimit;
  const frozen = state.overview?.frozen === true || state.freeze.succeeded;

  return (
    <>
      <View className="gap-1">
        <Text className="text-sm font-medium">{t("limitTitle")}</Text>
        {limit ? (
          <>
            <Text className="text-sm">
              {limit.exhausted
                ? t("limitExhausted")
                : t("limitRemaining", {
                    remaining: formatSafetyAmount(limit.remainingMinor, limit.currency, locale),
                    limit: formatSafetyAmount(limit.limitMinor, limit.currency, locale),
                  })}
            </Text>
            <Text className="text-xs text-muted-foreground">
              {t("limitSpent", {
                spent: formatSafetyAmount(limit.spentMinor, limit.currency, locale),
              })}
            </Text>
          </>
        ) : null}
      </View>

      <View className="gap-2">
        <Text className="text-sm font-medium">{t("freezeTitle")}</Text>
        {frozen ? (
          <Text className="text-xs text-destructive">{t("frozen")}</Text>
        ) : state.freeze.confirming ? (
          <View className="gap-2">
            <Input
              value={state.freeze.reason}
              onChangeText={state.freeze.setReason}
              placeholder={t("freezeReason")}
              maxLength={200}
              accessibilityLabel={t("freezeReason")}
            />
            <View className="flex-row gap-2">
              <Button
                variant="destructive"
                size="sm"
                onPress={state.freeze.confirm}
                disabled={state.freeze.pending}
              >
                <Text>{t("freezeConfirm")}</Text>
              </Button>
              <Button variant="outline" size="sm" onPress={state.freeze.cancel}>
                <Text>{t("freezeCancel")}</Text>
              </Button>
            </View>
          </View>
        ) : (
          <Button
            variant="destructive"
            size="sm"
            className="self-start"
            onPress={state.freeze.start}
          >
            <Text>{t("freezeAction")}</Text>
          </Button>
        )}
        {state.freeze.error ? (
          <Text accessibilityRole="alert" className="text-xs text-destructive">
            {t("freezeError")}
          </Text>
        ) : null}
      </View>
    </>
  );
}
