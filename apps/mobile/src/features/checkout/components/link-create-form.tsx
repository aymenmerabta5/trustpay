"use client";

import type * as React from "react";
import { Pressable, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import type { CheckoutLinksWorkspace } from "../use-checkout-links";

function CheckRow({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange(value: boolean): void;
  disabled?: boolean;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled: Boolean(disabled) }}
      className="min-h-11 flex-row items-center gap-3"
      disabled={disabled}
      onPress={() => onChange(!checked)}
    >
      <View
        className={`size-5 items-center justify-center rounded border ${
          checked ? "border-primary bg-primary" : "border-input bg-background"
        }`}
      >
        {checked ? <Text className="text-xs text-primary-foreground">✓</Text> : null}
      </View>
      <Text className="flex-1 text-sm">{label}</Text>
    </Pressable>
  );
}

export function LinkCreateForm({ ws }: { ws: CheckoutLinksWorkspace }): React.JSX.Element {
  const t = ws.t;
  const { form, flow } = ws;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("links.createTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        <View className="gap-2">
          <Text className="text-sm font-medium">{t("links.titleLabel")}</Text>
          <Input
            value={form.title}
            onChangeText={form.setTitle}
            maxLength={200}
            accessibilityLabel={t("links.titleLabel")}
          />
        </View>
        <View className="gap-2">
          <Text className="text-sm font-medium">{t("links.descriptionLabel")}</Text>
          <Input
            value={form.description}
            onChangeText={form.setDescription}
            maxLength={1000}
            multiline
            className="min-h-20 py-3"
            accessibilityLabel={t("links.descriptionLabel")}
          />
        </View>
        <CheckRow
          label={t("links.fixedAmountLabel")}
          checked={form.fixedAmount}
          onChange={form.setFixedAmount}
        />
        <View className="gap-2">
          <Text className="text-sm font-medium">{t("links.currencyLabel")}</Text>
          <View className="flex-row gap-2">
            {form.currencies.map((currency) => (
              <Button
                key={currency}
                size="sm"
                variant={currency === form.currency ? "default" : "outline"}
                accessibilityState={{ selected: currency === form.currency }}
                onPress={() => form.setCurrency(currency)}
              >
                {currency}
              </Button>
            ))}
          </View>
        </View>
        {form.fixedAmount ? (
          <View className="gap-2">
            <Text className="text-sm font-medium">{t("links.amountLabel")}</Text>
            <Input
              value={form.amount}
              onChangeText={form.setAmount}
              placeholder="50.00"
              keyboardType="decimal-pad"
              maxLength={18}
              accessibilityLabel={t("links.amountLabel")}
            />
            {form.amount.trim().length > 0 && form.amountMinor === null ? (
              <Text className="text-sm text-destructive" accessibilityRole="alert">
                {t("errors.invalidAmount")}
              </Text>
            ) : null}
          </View>
        ) : null}
        <CheckRow
          label={t("links.oneTimeLabel")}
          checked={form.oneTime}
          onChange={form.setOneTime}
        />
        <Button disabled={!form.canCreate} isLoading={flow.pending} onPress={flow.create}>
          {flow.pending ? t("links.creating") : t("links.create")}
        </Button>
      </CardContent>
    </Card>
  );
}
