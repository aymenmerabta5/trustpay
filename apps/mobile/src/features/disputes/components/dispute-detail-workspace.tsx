"use client";

import type * as React from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { useDisputeDetail } from "../use-dispute-detail";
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
          <>
            <Card>
              <CardHeader>
                <CardTitle>{t("detail.evidenceTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="gap-3">
                <Text className="text-sm font-medium">{t("detail.evidenceBodyLabel")}</Text>
                <Input
                  value={ws.evidenceForm.body}
                  onChangeText={ws.evidenceForm.setBody}
                  accessibilityLabel={t("detail.evidenceBodyLabel")}
                  maxLength={4000}
                  multiline
                  textAlignVertical="top"
                  className="h-24 py-2"
                />
                <Text className="text-sm font-medium">{t("detail.evidenceUrlLabel")}</Text>
                <Input
                  value={ws.evidenceForm.evidenceUrl}
                  onChangeText={ws.evidenceForm.setEvidenceUrl}
                  accessibilityLabel={t("detail.evidenceUrlLabel")}
                  placeholder="https://…"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  maxLength={2048}
                />
                <Button
                  disabled={flow.pending || ws.evidenceForm.body.trim().length === 0}
                  isLoading={flow.pending}
                  onPress={flow.submitEvidence}
                >
                  {t("detail.evidenceSubmit")}
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t("detail.messageTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="gap-3">
                <Text className="text-sm font-medium">{t("detail.messageLabel")}</Text>
                <Input
                  value={ws.messageForm.body}
                  onChangeText={ws.messageForm.setBody}
                  accessibilityLabel={t("detail.messageLabel")}
                  maxLength={4000}
                  multiline
                  textAlignVertical="top"
                  className="h-24 py-2"
                />
                <Button
                  variant="outline"
                  disabled={flow.pending || ws.messageForm.body.trim().length === 0}
                  isLoading={flow.pending}
                  onPress={flow.submitMessage}
                >
                  {t("detail.messageSubmit")}
                </Button>
              </CardContent>
            </Card>
          </>
        ) : item ? (
          <Text className="text-sm text-muted-foreground">{t("detail.closedNote")}</Text>
        ) : null}
      </View>
    </ScrollView>
  );
}
