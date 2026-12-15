"use client";

import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import type { RecurringFormValues } from "../models";

export function RecurringForm({
  form,
  pending,
  onCreate,
  t,
}: {
  form: RecurringFormValues;
  pending: boolean;
  onCreate(): void;
  t: (key: string) => string;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("recurring.createTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        <Text className="text-sm font-medium">{t("recurring.merchantLabel")}</Text>
        <Input
          value={form.merchantId}
          onChangeText={form.setMerchantId}
          placeholder={t("recurring.merchantPlaceholder")}
          accessibilityLabel={t("recurring.merchantLabel")}
          autoCapitalize="none"
          autoCorrect={false}
          textAlign="left"
        />
        <Text className="text-sm font-medium">{t("recurring.amountLabel")}</Text>
        <Input
          value={form.amount}
          onChangeText={form.setAmount}
          placeholder="12.00"
          accessibilityLabel={t("recurring.amountLabel")}
          keyboardType="decimal-pad"
          maxLength={24}
          textAlign="left"
        />
        {form.formattedAmount ? (
          <Text className="text-sm text-muted-foreground" style={{ writingDirection: "ltr" }}>
            {form.formattedAmount}
          </Text>
        ) : null}
        <Text className="text-sm font-medium">{t("recurring.currencyLabel")}</Text>
        <View className="flex-row flex-wrap gap-2">
          {form.currencyOptions.map((currency) => (
            <Button
              key={currency}
              size="sm"
              variant={form.currency === currency ? "default" : "outline"}
              accessibilityState={{ selected: form.currency === currency }}
              onPress={() => form.setCurrency(currency)}
            >
              {currency}
            </Button>
          ))}
        </View>
        <Text className="text-sm font-medium">{t("recurring.intervalLabel")}</Text>
        <View className="flex-row flex-wrap gap-2">
          {form.intervalOptions.map((interval) => (
            <Button
              key={interval}
              size="sm"
              variant={form.interval === interval ? "default" : "outline"}
              accessibilityState={{ selected: form.interval === interval }}
              onPress={() => form.setInterval(interval)}
            >
              {t(`recurring.intervals.${interval}`)}
            </Button>
          ))}
        </View>
        <Button
          disabled={pending || !form.merchantId.trim() || !form.amount.trim()}
          isLoading={pending}
          accessibilityLabel={t("recurring.create")}
          onPress={onCreate}
        >
          {pending ? t("recurring.creating") : t("recurring.create")}
        </Button>
      </CardContent>
    </Card>
  );
}
