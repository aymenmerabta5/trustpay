"use client";

import type * as React from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatMinor, type CompletedPaymentItem } from "../models";
import type { useDisputesPage } from "../use-disputes";

export function OpenDisputeForm({
  ws,
  t,
}: {
  ws: ReturnType<typeof useDisputesPage>;
  t: (key: string) => string;
}): React.JSX.Element {
  const { form, flow, payments } = ws;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("open.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        <Text className="text-sm text-muted-foreground">{t("open.paymentLabel")}</Text>
        {payments.error ? <Text className="text-sm text-destructive">{payments.error}</Text> : null}
        {payments.items.length === 0 && !payments.loading ? (
          <Text className="text-sm text-muted-foreground">{t("list.empty")}</Text>
        ) : null}
        {payments.items.map((payment: CompletedPaymentItem) => {
          const selected = payment.id === form.transferId;
          return (
            <Button
              key={payment.id}
              variant={selected ? "secondary" : "outline"}
              onPress={() => form.selectPayment(payment.id)}
            >
              {`${formatMinor(payment.amountMinor, payment.currency)}${payment.note ? ` · ${payment.note}` : ""}`}
            </Button>
          );
        })}
        {form.selectedAmountLabel ? (
          <Text className="text-sm text-muted-foreground">
            {`${t("open.amountLabel")}: ${form.selectedAmountLabel}`}
          </Text>
        ) : null}
        <Text className="text-sm text-muted-foreground">{t("open.reasonLabel")}</Text>
        <Button variant="outline" onPress={form.cycleReason}>
          {form.reasonLabel}
        </Button>
        <Input
          value={form.details}
          onChangeText={form.setDetails}
          placeholder={t("open.detailsPlaceholder")}
          maxLength={2000}
        />
        <View>
          <Button disabled={!flow.canSubmit} isLoading={flow.pending} onPress={flow.submit}>
            {flow.pending ? t("open.submitting") : t("open.submit")}
          </Button>
        </View>
      </CardContent>
    </Card>
  );
}
