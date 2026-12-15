"use client";

import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SUPPORTED_CURRENCIES } from "../models";
import type {
  RequestActionsView,
  RequestCreatedView,
  RequestFlowView,
  RequestFormValues,
} from "../models";
import { CurrencyChips } from "./currency-chips";
import { ShareLink } from "../share-link";

const CURRENCY_OPTIONS = SUPPORTED_CURRENCIES.map((currency) => ({
  value: currency,
  label: currency,
}));

export function RequestForm({
  form,
  created,
  flow,
  actions,
  t,
}: {
  form: RequestFormValues;
  created: RequestCreatedView;
  flow: RequestFlowView;
  actions: RequestActionsView;
  t: (key: string) => string;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("request.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-4">
        <View className="gap-1.5">
          <Label>{t("request.payerLabel")}</Label>
          <Input
            value={form.payerIdentifier}
            onChangeText={form.setPayerIdentifier}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel={t("request.payerLabel")}
          />
        </View>

        <View className="gap-1.5">
          <Label>{t("request.amountLabel")}</Label>
          <Input
            value={form.amount}
            onChangeText={form.setAmount}
            placeholder="20.00"
            keyboardType="decimal-pad"
            textAlign="left"
            accessibilityLabel={t("request.amountLabel")}
          />
        </View>

        <CurrencyChips
          label={t("request.currencyLabel")}
          value={form.currency}
          options={CURRENCY_OPTIONS}
          onChange={form.setCurrency}
        />

        <View className="gap-1.5">
          <Label>{t("request.expiryLabel")}</Label>
          <Input
            value={form.expiryDays}
            onChangeText={form.setExpiryDays}
            keyboardType="number-pad"
            textAlign="left"
            accessibilityLabel={t("request.expiryLabel")}
          />
        </View>

        <View className="gap-1.5">
          <Label>{t("request.noteLabel")}</Label>
          <Input
            value={form.note}
            onChangeText={form.setNote}
            maxLength={500}
            multiline
            textAlignVertical="top"
            className="h-auto min-h-24 py-2"
            accessibilityLabel={t("request.noteLabel")}
          />
        </View>

        <Button
          disabled={flow.pending}
          isLoading={flow.pending}
          accessibilityState={{ busy: flow.pending }}
          onPress={actions.create}
        >
          {flow.pending ? t("request.creating") : t("request.create")}
        </Button>

        {created.shareLink ? <ShareLink link={created.shareLink} t={t} /> : null}
      </CardContent>
    </Card>
  );
}
