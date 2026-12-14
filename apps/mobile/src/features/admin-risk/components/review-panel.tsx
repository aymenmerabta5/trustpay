import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { FormField } from "@/features/admin-users/components/admin-ui";
import { decisionKey, eventAmount, formatEventTime, formatRiskAmount } from "../model";
import type { FraudQueueModel } from "../use-fraud-queue";

export function ReviewPanel({
  model,
}: {
  model: Pick<
    FraudQueueModel,
    | "t"
    | "locale"
    | "selected"
    | "note"
    | "setNote"
    | "noteError"
    | "pending"
    | "pendingEventId"
    | "reviewErrorText"
    | "approve"
    | "reject"
    | "dismiss"
  >;
}): React.JSX.Element {
  const { t, selected, locale } = model;
  const amount = selected ? eventAmount(selected) : null;
  const busy = model.pending && model.pendingEventId === selected?.id;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("fraud.review")}</CardTitle>
        <CardDescription>
          {selected ? (selected.reason ?? selected.subjectType) : t("fraud.selectHint")}
        </CardDescription>
      </CardHeader>
      <CardContent className="gap-4">
        {model.reviewErrorText ? (
          <Alert accessibilityRole="alert" variant="destructive">
            <AlertTitle>{t("fraud.reviewErrorTitle")}</AlertTitle>
            <AlertDescription>{model.reviewErrorText}</AlertDescription>
          </Alert>
        ) : null}
        {!selected ? (
          <Text className="text-sm text-muted-foreground">{t("fraud.selectHint")}</Text>
        ) : (
          <>
            <View className="gap-2">
              <InfoRow label={t("fraud.decision")}>
                <Badge variant="secondary">{t(decisionKey(selected.decision))}</Badge>
              </InfoRow>
              <InfoRow label={t("fraud.score")}>
                <Text>{selected.score}</Text>
              </InfoRow>
              <InfoRow label={t("fraud.user")}>
                <Text selectable className="text-xs">
                  {selected.userId ?? "—"}
                </Text>
              </InfoRow>
              {amount ? (
                <InfoRow label={t("fraud.amount")}>
                  <Text>{formatRiskAmount(amount, locale)}</Text>
                </InfoRow>
              ) : null}
              <InfoRow label={t("fraud.createdAt")}>
                <Text className="text-sm">{formatEventTime(selected.createdAt, locale)}</Text>
              </InfoRow>
              {selected.ruleHits.length > 0 ? (
                <InfoRow label={t("fraud.reason")}>
                  <View className="flex-row flex-wrap gap-1">
                    {selected.ruleHits.map((hit, index) => (
                      <Badge key={`${hit.ruleCode}-${index}`} variant="outline">
                        {hit.ruleCode} +{hit.scoreContribution}
                      </Badge>
                    ))}
                  </View>
                </InfoRow>
              ) : null}
            </View>
            <FormField
              label={t("fraud.noteLabel")}
              description={t("fraud.noteDescription")}
              error={model.noteError}
            >
              <Input
                value={model.note}
                onChangeText={model.setNote}
                placeholder={t("fraud.notePlaceholder")}
                multiline
                numberOfLines={3}
                maxLength={2000}
                editable={!busy}
                className="h-24 py-2"
                textAlignVertical="top"
              />
            </FormField>
            <View className="flex-row flex-wrap gap-2">
              <Button disabled={busy} isLoading={busy} onPress={() => void model.approve()}>
                {t("fraud.approve")}
              </Button>
              <Button variant="destructive" disabled={busy} onPress={() => void model.reject()}>
                {t("fraud.reject")}
              </Button>
              <Button variant="outline" disabled={busy} onPress={() => void model.dismiss()}>
                {t("fraud.dismiss")}
              </Button>
            </View>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function InfoRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Text className="text-sm text-muted-foreground">{label}</Text>
      <View className="flex-1 items-end">{children}</View>
    </View>
  );
}
