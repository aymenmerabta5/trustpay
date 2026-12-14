"use client";

import type * as React from "react";
import { ScrollView, Text, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { useSendTransfer } from "../use-send-transfer";
import { SendForm } from "./send-form";
import { TransferHistoryList } from "./transfer-history-list";

export function SendWorkspace({
  form,
  flow,
  history,
  t,
}: ReturnType<typeof useSendTransfer> & { t: (key: string) => string }): React.JSX.Element {
  return (
    <ScrollView className="flex-1 bg-background">
      <View className="gap-4 p-5">
        <Text className="text-2xl font-bold">{t("send.title")}</Text>
        <Text className="text-sm text-muted-foreground">{t("send.description")}</Text>

        {flow.displayedError ? (
          <Alert variant="destructive">
            <AlertTitle>{t("errors.generic")}</AlertTitle>
            <AlertDescription>{flow.displayedError}</AlertDescription>
          </Alert>
        ) : null}

        <SendForm form={form} flow={flow} t={t} />

        {flow.challengeOpen ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("challenge.title")}</CardTitle>
              <CardDescription>{t("challenge.description")}</CardDescription>
            </CardHeader>
            <CardContent className="gap-2">
              <Button
                disabled={flow.pending}
                isLoading={flow.pending}
                onPress={flow.completeChallenge}
              >
                {t("challenge.continue")}
              </Button>
              <Button variant="outline" disabled={flow.pending} onPress={flow.cancelChallenge}>
                {t("challenge.cancel")}
              </Button>
            </CardContent>
          </Card>
        ) : null}

        <TransferHistoryList history={history} pending={flow.pending} t={t} />
      </View>
    </ScrollView>
  );
}
