"use client";

import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import type { RiskChallengeViewProps } from "../use-risk-challenge";

const ERROR_STATUS_KEYS = new Set(["challenge.expired", "challenge.locked", "challenge.consumed"]);

/**
 * Inline step-up card for a money-moving flow that hit a `challenge`
 * decision. Verifies the 6-digit code through payments.risk, then hands
 * control back to the owning flow to resume its original action.
 */
export function RiskStepUpCard({
  model,
  demoCode,
  onContinue,
  onCancel,
  resumePending,
}: {
  model: RiskChallengeViewProps;
  demoCode?: string | null;
  onContinue(): void;
  onCancel(): void;
  resumePending?: boolean;
}): React.JSX.Element {
  const {
    translate,
    challenge,
    isLoading,
    loadFailed,
    retry,
    code,
    setCode,
    submit,
    pending,
    verified,
    canSubmit,
    statusMessageKey,
    errorMessageKey,
    amountLabel,
    expiryLabel,
  } = model;
  const showForm = challenge?.status === "pending" && !statusMessageKey && !verified;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{translate("challenge.title")}</CardTitle>
        <CardDescription>{translate("challenge.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        {isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : loadFailed ? (
          <>
            <Alert variant="destructive">
              <AlertTitle>{translate("challenge.loadError")}</AlertTitle>
            </Alert>
            <Button variant="outline" onPress={retry}>
              {translate("challenge.retry")}
            </Button>
          </>
        ) : challenge ? (
          <>
            {amountLabel ? (
              <View className="flex-row justify-between gap-2">
                <Text className="text-muted-foreground">{translate("challenge.amount")}</Text>
                <Text className="font-semibold">{amountLabel}</Text>
              </View>
            ) : null}
            {challenge.reason ? (
              <View className="flex-row justify-between gap-2">
                <Text className="text-muted-foreground">{translate("challenge.reason")}</Text>
                <Text className="flex-1 text-end">{challenge.reason}</Text>
              </View>
            ) : null}
            <View className="flex-row justify-between gap-2">
              <Text className="text-muted-foreground">{translate("challenge.score")}</Text>
              <Text>{challenge.score}</Text>
            </View>
            {expiryLabel ? (
              <Text className="text-xs text-muted-foreground">{expiryLabel}</Text>
            ) : null}
            {demoCode ? (
              <Text className="text-xs text-muted-foreground" selectable>
                {translate("challenge.demoCode", { code: demoCode })}
              </Text>
            ) : null}

            {statusMessageKey ? (
              <Alert variant={ERROR_STATUS_KEYS.has(statusMessageKey) ? "destructive" : "default"}>
                <AlertDescription>{translate(statusMessageKey)}</AlertDescription>
              </Alert>
            ) : null}
            {errorMessageKey ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{translate(errorMessageKey)}</AlertDescription>
              </Alert>
            ) : null}

            {showForm ? (
              <View className="gap-2">
                <Text className="text-sm font-medium">{translate("challenge.codeLabel")}</Text>
                <Input
                  value={code}
                  onChangeText={setCode}
                  placeholder={translate("challenge.codePlaceholder")}
                  keyboardType="number-pad"
                  maxLength={6}
                  editable={!pending}
                  accessibilityLabel={translate("challenge.codeLabel")}
                />
                <Button disabled={!canSubmit} isLoading={pending} onPress={submit}>
                  {translate("challenge.verify")}
                </Button>
              </View>
            ) : null}

            {verified ? (
              <Button disabled={resumePending} isLoading={resumePending} onPress={onContinue}>
                {translate("challenge.continuePayment")}
              </Button>
            ) : null}
          </>
        ) : null}

        <Button variant="outline" disabled={pending} onPress={onCancel}>
          {translate("challenge.cancel")}
        </Button>
      </CardContent>
    </Card>
  );
}
