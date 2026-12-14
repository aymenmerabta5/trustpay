"use client";

import type * as React from "react";
import { ScrollView, Text, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinor } from "../models";
import type { useDisputeDetail } from "../use-dispute-detail";
import { DisputeTimeline } from "./dispute-timeline";

export function DisputeDetailWorkspace({
  ws,
}: {
  ws: ReturnType<typeof useDisputeDetail>;
}): React.JSX.Element {
  const { dispute, flow, t } = ws;
  const item = dispute.item;

  return (
    <ScrollView className="flex-1 bg-background">
      <View className="gap-4 p-5">
        <Text className="text-2xl font-bold">{t("detail.title")}</Text>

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
          <Alert variant="destructive">
            <AlertDescription>{dispute.error}</AlertDescription>
          </Alert>
        ) : null}

        {item ? (
          <Card>
            <CardHeader>
              <CardTitle>
                {`${formatMinor(item.amountMinor, item.currency)} · ${t(`status.${item.status}`)}`}
              </CardTitle>
            </CardHeader>
            <CardContent className="gap-2">
              <Text className="text-sm text-muted-foreground">
                {`${t("detail.reason")}: ${t(`reasons.${item.reasonCode}`)}`}
              </Text>
              {item.resolution ? (
                <Text className="text-sm text-muted-foreground">
                  {`${t("admin.resolutions")}: ${t(`admin.resolutions.${item.resolution}`)}`}
                </Text>
              ) : null}
              {item.resolutionNote ? <Text className="text-sm">{item.resolutionNote}</Text> : null}
              <Text className="text-sm text-muted-foreground">{t("detail.freezeNote")}</Text>
              {flow.canEscalate ? (
                <Button variant="outline" disabled={flow.pending} onPress={flow.escalate}>
                  {t("detail.escalate")}
                </Button>
              ) : null}
            </CardContent>
          </Card>
        ) : dispute.loading ? (
          <Skeleton className="h-24 w-full" />
        ) : null}

        <DisputeTimeline timeline={ws.timeline} t={t} />

        {flow.canContribute ? (
          <>
            <Card>
              <CardHeader>
                <CardTitle>{t("detail.evidenceTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="gap-3">
                <Input
                  value={ws.evidenceForm.body}
                  onChangeText={ws.evidenceForm.setBody}
                  placeholder={t("detail.evidenceBodyLabel")}
                  maxLength={4000}
                />
                <Input
                  value={ws.evidenceForm.evidenceUrl}
                  onChangeText={ws.evidenceForm.setEvidenceUrl}
                  placeholder={t("detail.evidenceUrlLabel")}
                  autoCapitalize="none"
                  maxLength={2048}
                />
                <Button
                  disabled={flow.pending}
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
                <Input
                  value={ws.messageForm.body}
                  onChangeText={ws.messageForm.setBody}
                  placeholder={t("detail.messageLabel")}
                  maxLength={4000}
                />
                <Button
                  variant="outline"
                  disabled={flow.pending}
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
