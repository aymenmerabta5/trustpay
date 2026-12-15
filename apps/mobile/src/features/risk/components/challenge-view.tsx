"use client";

import type * as React from "react";
import { ScrollView, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { customerSafetyMessage } from "../model";
import type { RiskChallengeViewProps } from "../use-risk-challenge";

const ERROR_STATUS_KEYS = new Set(["challenge.expired", "challenge.locked", "challenge.consumed"]);

export function ChallengeView({
  translate,
  locale,
  challenge,
  isLoading,
  loadFailed,
  retry,
  code,
  setCode,
  submit,
  pending,
  canSubmit,
  statusMessageKey,
  errorMessageKey,
  amountLabel,
  expiryLabel,
}: RiskChallengeViewProps): React.JSX.Element {
  const showForm = challenge?.status === "pending" && !statusMessageKey;
  const safety = challenge ? customerSafetyMessage(challenge.reason ?? "", locale) : null;
  return (
    <ScrollView className="flex-1 bg-background">
      <View className="gap-4 p-5">
        <Text className="text-2xl font-bold">{translate("challenge.title")}</Text>
        <Text className="text-base text-muted-foreground">
          {translate("challenge.description")}
        </Text>

        {isLoading ? (
          <Text className="text-base text-muted-foreground">{translate("challenge.loading")}</Text>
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
            <Card>
              <CardHeader>
                <CardTitle>{translate("challenge.title")}</CardTitle>
              </CardHeader>
              <CardContent className="gap-2">
                {amountLabel ? (
                  <Text className="text-base">
                    {translate("challenge.amount")}: {amountLabel}
                  </Text>
                ) : null}
                {safety ? (
                  <>
                    <Text className="text-base font-medium">{safety.title}</Text>
                    <Text className="text-sm text-muted-foreground">{safety.body}</Text>
                  </>
                ) : null}
                {expiryLabel ? <Text className="text-base">{expiryLabel}</Text> : null}
              </CardContent>
            </Card>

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
              <View className="gap-3">
                <Text className="text-base font-medium">{translate("challenge.codeLabel")}</Text>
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
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}
