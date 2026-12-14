"use client";

import type * as React from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
        <Input
          value={form.merchantId}
          onChangeText={form.setMerchantId}
          placeholder={t("recurring.merchantPlaceholder")}
          autoCapitalize="none"
        />
        <Input
          value={form.amount}
          onChangeText={form.setAmount}
          placeholder="12.00"
          keyboardType="decimal-pad"
        />
        <View className="flex-row gap-2">
          <View className="flex-1 gap-1">
            <Text className="text-sm text-muted-foreground">{t("recurring.currencyLabel")}</Text>
            <Button variant="outline" onPress={() => form.setCurrency(form.currency)}>
              {form.currency.toUpperCase()}
            </Button>
          </View>
          <View className="flex-1 gap-1">
            <Text className="text-sm text-muted-foreground">{t("recurring.intervalLabel")}</Text>
            <Button variant="outline" onPress={form.cycleInterval}>
              {t(`recurring.intervals.${form.interval}`)}
            </Button>
          </View>
        </View>
        <Button disabled={pending} isLoading={pending} onPress={onCreate}>
          {t("recurring.create")}
        </Button>
      </CardContent>
    </Card>
  );
}
