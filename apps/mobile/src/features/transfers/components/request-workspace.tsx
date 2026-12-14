"use client";

import type * as React from "react";
import { ScrollView, Text, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { useRequestMoney } from "../use-request-money";
import { RequestForm } from "./request-form";
import { RequestList } from "./request-list";

export function RequestWorkspace({
  form,
  created,
  lists,
  flow,
  actions,
  t,
}: ReturnType<typeof useRequestMoney> & { t: (key: string) => string }): React.JSX.Element {
  return (
    <ScrollView className="flex-1 bg-background">
      <View className="gap-4 p-5">
        <Text className="text-2xl font-bold">{t("request.title")}</Text>
        <Text className="text-sm text-muted-foreground">{t("request.description")}</Text>

        {flow.displayedError ? (
          <Alert variant="destructive">
            <AlertTitle>{t("errors.generic")}</AlertTitle>
            <AlertDescription>{flow.displayedError}</AlertDescription>
          </Alert>
        ) : null}
        {lists.error ? (
          <Alert variant="destructive">
            <AlertDescription>{lists.error}</AlertDescription>
          </Alert>
        ) : null}

        <RequestForm form={form} created={created} flow={flow} actions={actions} t={t} />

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
                onPress={actions.completeChallenge}
              >
                {t("challenge.continue")}
              </Button>
              <Button variant="outline" disabled={flow.pending} onPress={actions.cancelChallenge}>
                {t("challenge.cancel")}
              </Button>
            </CardContent>
          </Card>
        ) : null}

        <RequestList lists={lists} flow={flow} actions={actions} t={t} />
      </View>
    </ScrollView>
  );
}
