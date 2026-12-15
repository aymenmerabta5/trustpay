import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import type { SafetyTranslate } from "../use-safety-translations";
import type { SafetySettings } from "../use-safety-settings";

/** Trusted merchants: add a merchant to the list, or revoke one. */
export function SafetyTrusted({
  state,
  t,
}: {
  state: SafetySettings;
  t: SafetyTranslate;
}): React.JSX.Element {
  return (
    <View className="gap-1">
      <Text className="text-sm font-medium">{t("trustedTitle")}</Text>
      <View className="flex-row items-center gap-2">
        <Input
          className="flex-1"
          value={state.trust.merchantId}
          onChangeText={state.trust.setMerchantId}
          placeholder={t("trustedAddPlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={state.trust.add}
          accessibilityLabel={t("trustedAddPlaceholder")}
        />
        <Button
          variant="outline"
          size="sm"
          onPress={state.trust.add}
          disabled={state.trust.merchantId.trim().length === 0}
        >
          <Text>{t("trustedAdd")}</Text>
        </Button>
      </View>
      {state.trustedMerchants.length === 0 ? (
        <Text className="text-xs text-muted-foreground">{t("trustedEmpty")}</Text>
      ) : (
        state.trustedMerchants.map((merchant) => (
          <View key={merchant.merchantId} className="flex-row items-center justify-between gap-2">
            <Text className="flex-1 text-sm">{merchant.businessName}</Text>
            <Button
              variant="outline"
              size="sm"
              onPress={() => state.untrust.remove(merchant.merchantId)}
              disabled={state.untrust.pendingMerchantId === merchant.merchantId}
            >
              <Text>{t("untrust")}</Text>
            </Button>
          </View>
        ))
      )}
      {state.untrust.error ? (
        <Text accessibilityRole="alert" className="text-xs text-destructive">
          {t("trustError")}
        </Text>
      ) : null}
    </View>
  );
}
