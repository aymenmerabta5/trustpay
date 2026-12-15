"use client";

import type * as React from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import type { useDisputeDetail } from "../use-dispute-detail";

export function DisputeContributionForms({
  ws,
}: {
  ws: ReturnType<typeof useDisputeDetail>;
}): React.JSX.Element {
  const { flow, t, evidenceForm, messageForm } = ws;
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t("detail.evidenceTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="gap-3">
          <Text className="text-sm font-medium">{t("detail.evidenceBodyLabel")}</Text>
          <Input
            value={evidenceForm.body}
            onChangeText={evidenceForm.setBody}
            accessibilityLabel={t("detail.evidenceBodyLabel")}
            maxLength={4000}
            multiline
            textAlignVertical="top"
            className="h-24 py-2"
          />
          <Text className="text-sm font-medium">{t("detail.evidenceUrlLabel")}</Text>
          <Input
            value={evidenceForm.evidenceUrl}
            onChangeText={evidenceForm.setEvidenceUrl}
            accessibilityLabel={t("detail.evidenceUrlLabel")}
            placeholder="https://…"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            maxLength={2048}
            textAlign="left"
          />
          <Button
            disabled={flow.pending || evidenceForm.body.trim().length === 0}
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
            value={messageForm.body}
            onChangeText={messageForm.setBody}
            accessibilityLabel={t("detail.messageLabel")}
            maxLength={4000}
            multiline
            textAlignVertical="top"
            className="h-24 py-2"
          />
          <Button
            variant="outline"
            disabled={flow.pending || messageForm.body.trim().length === 0}
            isLoading={flow.pending}
            onPress={flow.submitMessage}
          >
            {t("detail.messageSubmit")}
          </Button>
        </CardContent>
      </Card>
    </>
  );
}
