"use client";

import type * as React from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { useDisputeDetail } from "../use-dispute-detail";
import { DisputeContributionForms } from "./dispute-contribution-forms";
import { DisputeSummary } from "./dispute-summary";
import { DisputeTimeline } from "./dispute-timeline";

export function DisputeDetailWorkspace({
  ws,
}: {
  ws: ReturnType<typeof useDisputeDetail>;
}): React.JSX.Element {
  const { dispute, flow, timeline, t } = ws;
  const item = dispute.item;

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      refreshControl={
        <RefreshControl
          refreshing={dispute.refreshing || timeline.refreshing}
          onRefresh={ws.refresh}
        />
      }
    >
      <View className="gap-4 p-5">
        <Button variant="ghost" size="sm" className="self-start" onPress={ws.goBack}>
          {t("detail.back")}
        </Button>
        <Text accessibilityRole="header" className="text-2xl font-bold">
          {t("detail.title")}
        </Text>

        {flow.displayedError ? (
          <Alert variant="destructive">
            <AlertTitle>{t("errors.generic")}</AlertTitle>
            <AlertDescription>{flow.displayedError}</AlertDescription>
          </Alert>
        ) : null}
        {flow.notice ? (
          <Alert>
            <AlertTitle>{t("detail.updated")}</AlertTitle>
            <AlertDescription>{flow.notice}</AlertDescription>
          </Alert>
        ) : null}

        {dispute.error ? (
          <View className="gap-2">
            <Alert variant="destructive">
              <AlertTitle>{t("detail.unavailableTitle")}</AlertTitle>
              <AlertDescription>{dispute.error}</AlertDescription>
            </Alert>
            <Button variant="outline" size="sm" className="self-start" onPress={dispute.retry}>
              {t("common.retry")}
            </Button>
          </View>
        ) : null}

        {item ? (
          <DisputeSummary
            dispute={item}
            showOpener={false}
            canEscalate={flow.canEscalate}
            pending={flow.pending}
            onEscalate={flow.escalate}
            t={t}
          />
        ) : dispute.loading ? (
          <Skeleton className="h-32 w-full" />
        ) : null}

        <DisputeTimeline timeline={timeline} t={t} />

        {flow.canContribute ? (
          <DisputeContributionForms ws={ws} />
        ) : item ? (
          <Text className="text-sm text-muted-foreground">{t("detail.closedNote")}</Text>
        ) : null}
      </View>
    </ScrollView>
  );
}
