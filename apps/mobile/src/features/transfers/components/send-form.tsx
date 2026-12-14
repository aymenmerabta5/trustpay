"use client";

import type * as React from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatMinor, SUPPORTED_CURRENCIES } from "../models";
import type { SendFlow, SendFormValues } from "../models";

function CurrencyCycle({
  label,
  value,
  includeSame,
  onCycle,
}: {
  label: string;
  value: string;
  includeSame?: boolean;
  onCycle(): void;
}): React.JSX.Element {
  const display = includeSame && value === "same" ? "—" : value.toUpperCase();
  return (
    <View className="gap-1">
      <Text className="text-sm text-muted-foreground">{label}</Text>
      <Button variant="outline" onPress={onCycle}>
        {display}
      </Button>
    </View>
  );
}

function cycleValue(current: string, allowSame: boolean): string {
  const options = allowSame ? ["same", ...SUPPORTED_CURRENCIES] : [...SUPPORTED_CURRENCIES];
  const index = options.indexOf(current);
  return options[(index + 1) % options.length] ?? "USD";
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
  if (flow.step === "done" && flow.result) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("receipt.title")}</CardTitle>
          <CardDescription>{`${t("receipt.status")}: ${flow.result.status}`}</CardDescription>
        </CardHeader>
        <CardContent className="gap-2">
          <Text>
            {`${t("receipt.amount")}: ${formatMinor(flow.result.amountMinor, flow.result.currency)}`}
          </Text>
          <Text>
            {`${t("receipt.fee")}: ${formatMinor(flow.result.feeMinor, flow.result.currency)}`}
          </Text>
          <Text>
            {`${t("receipt.net")}: ${formatMinor(flow.result.netMinor, flow.result.currency)}`}
          </Text>
          {flow.result.status === "held" ? (
            <Text className="text-sm text-muted-foreground">{t("receipt.heldNote")}</Text>
          ) : null}
          <Button onPress={flow.sendAnother}>{t("receipt.sendAnother")}</Button>
        </CardContent>
      </Card>
    );
  }
  if (flow.step === "review") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("send.title")}</CardTitle>
        </CardHeader>
        <CardContent className="gap-3">
          <Text>{form.recipientIdentifier}</Text>
          <Text>{form.formattedAmount ?? "—"}</Text>
          {form.isCrossCurrency ? (
            <Text className="text-sm text-muted-foreground">{t("send.fxFeeNote")}</Text>
          ) : null}
          <View className="flex-row gap-2">
            <Button variant="outline" disabled={flow.pending} onPress={flow.back}>
              {t("send.back")}
            </Button>
            <Button disabled={flow.pending} isLoading={flow.pending} onPress={flow.submit}>
              {t("send.confirmSend")}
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
      <CardContent className="gap-3">
        <Input
          value={form.recipientIdentifier}
          onChangeText={form.setRecipientIdentifier}
          placeholder={t("send.recipientPlaceholder")}
          autoCapitalize="none"
        />
        <Input
          value={form.amount}
          onChangeText={form.setAmount}
          placeholder="50.00"
          keyboardType="decimal-pad"
        />
        <CurrencyCycle
          label={t("send.currencyLabel")}
          value={form.currency}
          onCycle={() => form.setCurrency(cycleValue(form.currency, false))}
        />
        <CurrencyCycle
          label={t("send.recipientCurrencyLabel")}
          value={form.recipientCurrency}
          includeSame
          onCycle={() => form.setRecipientCurrency(cycleValue(form.recipientCurrency, true))}
        />
        {form.isCrossCurrency ? (
          <Text className="text-sm text-muted-foreground">{t("send.fxFeeNote")}</Text>
        ) : null}
        <Input
          value={form.note}
          onChangeText={form.setNote}
          placeholder={t("send.noteLabel")}
          maxLength={500}
        />
        <Button
          variant={form.escrowHold ? "secondary" : "outline"}
          disabled={form.isCrossCurrency}
          onPress={() => form.setEscrowHold(!form.escrowHold)}
        >
          {form.escrowHold ? "✓ " : ""}
          {t("send.escrowLabel")}
        </Button>
        <Button disabled={flow.pending} isLoading={flow.pending} onPress={flow.review}>
          {t("send.continue")}
        </Button>
      </CardContent>
    </Card>
  );
}
