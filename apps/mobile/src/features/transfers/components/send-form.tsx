"use client";

import type * as React from "react";
import { Pressable, Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { SUPPORTED_CURRENCIES } from "../models";
import type { SendFlow, SendFormValues } from "../models";
import { CurrencyChips, type CurrencyOption } from "./currency-chips";
import { DetailRow } from "./detail-row";

const CURRENCY_OPTIONS: CurrencyOption[] = SUPPORTED_CURRENCIES.map((currency) => ({
  value: currency,
  label: currency,
}));

function EscrowToggle({
  checked,
  disabled,
  label,
  onToggle,
}: {
  checked: boolean;
  disabled: boolean;
  label: string;
  onToggle(): void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onToggle}
      className={cn("min-h-11 flex-row items-center gap-3", disabled && "opacity-50")}
    >
      <View
        className={cn(
          "size-5 items-center justify-center rounded border border-input",
          checked && "border-primary bg-primary",
        )}
      >
        {checked ? <Text className="text-xs text-primary-foreground">✓</Text> : null}
      </View>
      <Text className="flex-1 text-sm text-foreground">{label}</Text>
    </Pressable>
  );
}

export function SendForm({
  form,
  flow,
  t,
}: {
  form: SendFormValues;
  flow: SendFlow;
  t: (key: string) => string;
}): React.JSX.Element {
  if (flow.step === "review") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("send.title")}</CardTitle>
        </CardHeader>
        <CardContent className="gap-3">
          <DetailRow label={t("send.recipientLabel")} value={form.recipientIdentifier} />
          <DetailRow label={t("send.amountLabel")} value={form.formattedAmount ?? "—"} />
          <DetailRow label={t("send.currencyLabel")} value={form.currency} />
          {form.isCrossCurrency ? (
            <DetailRow label={t("send.recipientCurrencyLabel")} value={form.recipientCurrency} />
          ) : null}
          {form.isCrossCurrency ? (
            <Text className="text-sm text-muted-foreground">{t("send.fxFeeNote")}</Text>
          ) : null}
          <View className="flex-row gap-2">
            <Button
              variant="outline"
              className="flex-1"
              disabled={flow.pending}
              onPress={flow.back}
            >
              {t("send.back")}
            </Button>
            <Button
              className="flex-1"
              disabled={flow.pending}
              isLoading={flow.pending}
              onPress={flow.submit}
            >
              {flow.pending ? t("send.sending") : t("send.confirmSend")}
            </Button>
          </View>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("send.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-4">
        <View className="gap-1.5">
          <Label>{t("send.recipientLabel")}</Label>
          <Input
            value={form.recipientIdentifier}
            onChangeText={form.setRecipientIdentifier}
            placeholder={t("send.recipientPlaceholder")}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel={t("send.recipientLabel")}
          />
        </View>

        <View className="gap-1.5">
          <Label>{t("send.amountLabel")}</Label>
          <Input
            value={form.amount}
            onChangeText={form.setAmount}
            placeholder="50.00"
            keyboardType="decimal-pad"
            accessibilityLabel={t("send.amountLabel")}
          />
        </View>

        <CurrencyChips
          label={t("send.currencyLabel")}
          value={form.currency}
          options={CURRENCY_OPTIONS}
          onChange={form.setCurrency}
        />

        <CurrencyChips
          label={t("send.recipientCurrencyLabel")}
          value={form.recipientCurrency}
          options={[{ value: "same", label: t("send.sameCurrency") }, ...CURRENCY_OPTIONS]}
          onChange={form.setRecipientCurrency}
        />

        {form.isCrossCurrency ? (
          <Text className="text-sm text-muted-foreground">{t("send.fxFeeNote")}</Text>
        ) : null}

        <View className="gap-1.5">
          <Label>{t("send.noteLabel")}</Label>
          <Input
            value={form.note}
            onChangeText={form.setNote}
            maxLength={500}
            multiline
            textAlignVertical="top"
            className="h-auto min-h-24 py-2"
            accessibilityLabel={t("send.noteLabel")}
          />
        </View>

        <EscrowToggle
          checked={form.escrowHold}
          disabled={form.isCrossCurrency}
          label={t("send.escrowLabel")}
          onToggle={() => form.setEscrowHold(!form.escrowHold)}
        />

        <Button disabled={flow.pending} isLoading={flow.pending} onPress={flow.review}>
          {t("send.continue")}
        </Button>
      </CardContent>
    </Card>
  );
}
