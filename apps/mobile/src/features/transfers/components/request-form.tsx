"use client";

import type * as React from "react";
import { Text } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type {
  RequestActionsView,
  RequestCreatedView,
  RequestFlowView,
  RequestFormValues,
} from "../models";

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
      <CardContent className="gap-3">
        <Input
          value={form.payerIdentifier}
          onChangeText={form.setPayerIdentifier}
          placeholder={t("request.payerLabel")}
          autoCapitalize="none"
        />
        <Input
          value={form.amount}
          onChangeText={form.setAmount}
          placeholder="20.00"
          keyboardType="decimal-pad"
        />
        <Button variant="outline" onPress={form.cycleCurrency}>
          {form.currency}
        </Button>
        <Input
          value={form.note}
          onChangeText={form.setNote}
          placeholder={t("request.noteLabel")}
          maxLength={500}
        />
        <Input
          value={form.expiryDays}
          onChangeText={form.setExpiryDays}
          placeholder={t("request.expiryLabel")}
          keyboardType="number-pad"
        />
        <Button disabled={flow.pending} isLoading={flow.pending} onPress={actions.create}>
          {t("request.create")}
        </Button>
        {created.shareLink ? (
          <Text className="text-sm text-muted-foreground">
            {`${t("request.linkLabel")}: ${created.shareLink}`}
          </Text>
        ) : null}
      </CardContent>
    </Card>
  );
}
