import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import type { usePayToken } from "../use-pay-token";

/** Amount (when the link is open), guest email and the pay action. */
export function PayConfirmForm({ ws }: { ws: ReturnType<typeof usePayToken> }): React.JSX.Element {
  const { t } = ws;
  return (
    <>
      {ws.amount.needsInput ? (
        <View className="gap-2">
          <Text className="text-sm font-medium">{t("pay.amountLabel")}</Text>
          <Input
            value={ws.amount.value}
            onChangeText={ws.amount.set}
            placeholder="50.00"
            keyboardType="decimal-pad"
            maxLength={18}
            accessibilityLabel={t("pay.amountLabel")}
          />
          {ws.amount.error ? (
            <Text accessibilityRole="alert" className="text-sm text-destructive">
              {ws.amount.error}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View className="gap-2">
        <Text className="text-sm font-medium">{t("pay.guestEmailLabel")}</Text>
        <Input
          value={ws.email.value}
          onChangeText={ws.email.set}
          placeholder="you@example.com"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="go"
          onSubmitEditing={ws.flow.pay}
          accessibilityLabel={t("pay.guestEmailLabel")}
        />
        {ws.email.error ? (
          <Text accessibilityRole="alert" className="text-sm text-destructive">
            {ws.email.error}
          </Text>
        ) : (
          <Text className="text-xs text-muted-foreground">{t("pay.guestEmailHint")}</Text>
        )}
      </View>

      <Button
        disabled={ws.flow.pending || ws.email.error !== null}
        isLoading={ws.flow.pending}
        onPress={ws.flow.pay}
      >
        {ws.flow.pending ? t("pay.paying") : t("pay.pay")}
      </Button>
    </>
  );
}
