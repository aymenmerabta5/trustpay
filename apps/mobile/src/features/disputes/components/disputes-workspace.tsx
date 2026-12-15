"use client";

import type * as React from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { useDisputesPage } from "../use-disputes";
import { AdminDisputesWorkspace } from "@/features/admin-disputes/admin-disputes-workspace";
import { DisputeList } from "./dispute-list";
import { OpenDisputeForm } from "./open-dispute-form";

export function DisputesWorkspace({
  ws,
  isAdmin,
}: {
  ws: ReturnType<typeof useDisputesPage>;
  isAdmin: boolean;
}): React.JSX.Element {
  const { flow, t } = ws;
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      refreshControl={
        <RefreshControl
          refreshing={ws.list.refreshing || ws.payments.refreshing}
          onRefresh={() => {
            ws.list.refresh();
            ws.payments.refresh();
          }}
        />
      }
    >
      <View className="gap-4 p-5">
        <Text accessibilityRole="header" className="text-2xl font-bold">
          {t("list.pageTitle")}
        </Text>
        <Text className="text-sm text-muted-foreground">{t("list.description")}</Text>

        <Alert>
          <AlertTitle>{t("protection.title")}</AlertTitle>
          <AlertDescription>{t("protection.body")}</AlertDescription>
        </Alert>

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
              <Button
                size="sm"
                variant="outline"
                className="mt-2 self-start"
                onPress={flow.openCreated}
              >
                {t("open.viewDispute")}
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}

        <OpenDisputeForm ws={ws} t={t} />

        <DisputeList list={ws.list} t={t} />

        {isAdmin ? (
          <View className="border-t border-border pt-4">
            <AdminDisputesWorkspace />
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}
