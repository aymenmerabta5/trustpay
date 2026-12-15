"use client";

import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import { formatMinor } from "../models";
import type { useDisputesPage } from "../use-disputes";

export function OpenDisputeForm({
  ws,
  t,
}: {
  ws: ReturnType<typeof useDisputesPage>;
  t: (key: string) => string;
}): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const { form, flow, payments } = ws;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("open.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        <Text className="text-sm font-medium">{t("open.paymentLabel")}</Text>
        {payments.error ? (
          <View className="gap-2">
            <Text className="text-sm text-destructive">{payments.error}</Text>
            <Button variant="outline" size="sm" className="self-start" onPress={payments.retry}>
              {t("common.retry")}
            </Button>
          </View>
        ) : null}
        {payments.loading && payments.items.length === 0 ? (
          <Skeleton className="h-11 w-full" />
        ) : payments.items.length === 0 ? (
          payments.error ? null : (
            <Text className="text-sm text-muted-foreground">{t("open.noPayments")}</Text>
          )
        ) : (
          <View className="gap-2">
            {payments.items.map((payment) => {
              const selected = payment.id === form.transferId;
              return (
                <Button
                  key={payment.id}
                  variant={selected ? "secondary" : "outline"}
                  accessibilityState={{ selected }}
                  onPress={() => form.selectPayment(payment.id)}
                >
                  {`${formatMinor(payment.amountMinor, payment.currency, locale)}${payment.note ? ` · ${payment.note}` : ""}`}
                </Button>
              );
            })}
          </View>
        )}
        {form.selectedAmountLabel ? (
          <Text className="text-sm text-muted-foreground">
            {`${t("open.amountLabel")}: ${form.selectedAmountLabel}`}
          </Text>
        ) : null}
        <Text className="text-sm font-medium">{t("open.reasonLabel")}</Text>
        <View className="flex-row flex-wrap gap-2">
          {form.reasonOptions.map((option) => (
            <Button
              key={option.value}
              size="sm"
              variant={form.reasonCode === option.value ? "default" : "outline"}
              accessibilityState={{ selected: form.reasonCode === option.value }}
              onPress={() => form.setReasonCode(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </View>
        <Text className="text-sm font-medium">{t("open.detailsLabel")}</Text>
        <Input
          value={form.details}
          onChangeText={form.setDetails}
          placeholder={t("open.detailsPlaceholder")}
          accessibilityLabel={t("open.detailsLabel")}
          maxLength={2000}
          multiline
          textAlignVertical="top"
          className="h-24 py-2"
        />
        <Button disabled={!flow.canSubmit} isLoading={flow.pending} onPress={flow.submit}>
          {flow.pending ? t("open.submitting") : t("open.submit")}
        </Button>
      </CardContent>
    </Card>
  );
}
