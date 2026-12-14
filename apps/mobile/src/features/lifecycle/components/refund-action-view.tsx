"use client";

import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { RefundRequestModel } from "../use-refund-request";

/** Pure view for the mobile refund action; workflow lives in use-refund-request.ts. */
export function RefundActionView({
  model,
  t,
}: {
  model: RefundRequestModel;
  t: (key: string) => string;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("refunds.dialogTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        {model.displayedError ? (
          <Alert variant="destructive">
            <AlertTitle>{t("errors.generic")}</AlertTitle>
            <AlertDescription>{model.displayedError}</AlertDescription>
          </Alert>
        ) : null}
        {model.open ? (
          <View className="gap-3">
            <Input
              value={model.amount}
              onChangeText={model.setAmount}
              placeholder={t("refunds.amountLabel")}
              keyboardType="decimal-pad"
            />
            <Input
              value={model.reason}
              onChangeText={model.setReason}
              placeholder={t("refunds.reasonLabel")}
              maxLength={500}
            />
            <View className="flex-row gap-2">
              <Button variant="outline" disabled={model.pending} onPress={model.toggleOpen}>
                {t("refunds.cancel")}
              </Button>
              <Button disabled={model.pending} isLoading={model.pending} onPress={model.submit}>
                {t("refunds.submit")}
              </Button>
            </View>
          </View>
        ) : (
          <Button
            variant="outline"
            disabled={model.pending}
            isLoading={model.pending}
            onPress={model.toggleOpen}
          >
            {t("refunds.requestAction")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
