"use client";

import type * as React from "react";
import { ScrollView, Text, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { useDisputesPage } from "../use-disputes";
import { DisputeList } from "./dispute-list";
import { OpenDisputeForm } from "./open-dispute-form";

export function DisputesWorkspace({
  ws,
}: {
  ws: ReturnType<typeof useDisputesPage>;
}): React.JSX.Element {
  const { flow, t } = ws;
  return (
    <ScrollView className="flex-1 bg-background">
      <View className="gap-4 p-5">
        <Text className="text-2xl font-bold">{t("list.pageTitle")}</Text>
        <Text className="text-sm text-muted-foreground">{t("list.description")}</Text>

        <Card>
          <CardHeader>
            <CardTitle>{t("protection.title")}</CardTitle>
          </CardHeader>
          <CardContent>
            <Text className="text-sm text-muted-foreground">{t("protection.body")}</Text>
          </CardContent>
        </Card>

        {flow.displayedError ? (
          <Alert variant="destructive">
            <AlertTitle>{t("errors.generic")}</AlertTitle>
            <AlertDescription>{flow.displayedError}</AlertDescription>
          </Alert>
        ) : null}

        {flow.createdId ? (
          <Alert>
            <AlertTitle>{t("open.createdTitle")}</AlertTitle>
            <AlertDescription>
              <View className="gap-2">
                <Text className="text-sm">{t("open.viewDispute")}</Text>
                <Button size="sm" variant="outline" onPress={flow.openCreated}>
                  {t("open.viewDispute")}
                </Button>
              </View>
            </AlertDescription>
          </Alert>
        ) : null}

        <OpenDisputeForm ws={ws} t={t} />

        <DisputeList list={ws.list} t={t} />
      </View>
    </ScrollView>
  );
}
