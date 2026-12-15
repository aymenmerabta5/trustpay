"use client";

import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import { formatMinor, type DisputeItem } from "../models";

function DetailRow({
  label,
  value,
  ltr,
}: {
  label: string;
  value: string;
  ltr?: boolean;
}): React.JSX.Element {
  return (
    <View className="gap-0.5">
      <Text className="text-sm text-muted-foreground">{label}</Text>
      <Text className="text-sm" style={ltr ? { writingDirection: "ltr" } : undefined}>
        {value}
      </Text>
    </View>
  );
}

export function DisputeSummary({
  dispute,
  showOpener,
  canEscalate,
  pending,
  onEscalate,
  t,
}: {
  dispute: DisputeItem;
  showOpener: boolean;
  canEscalate: boolean;
  pending: boolean;
  onEscalate(): void;
  t: (key: string) => string;
}): React.JSX.Element {
  const { locale } = usePlatformI18n();
  return (
    <Card>
      <CardHeader>
        <CardTitle style={{ writingDirection: "ltr" }}>
          {formatMinor(dispute.amountMinor, dispute.currency, locale)}
        </CardTitle>
        <View className="flex-row flex-wrap gap-2">
          <Badge variant="outline">{t(`status.${dispute.status}`)}</Badge>
          {dispute.resolution ? (
            <Badge variant="secondary">{t(`admin.resolutions.${dispute.resolution}`)}</Badge>
          ) : null}
        </View>
      </CardHeader>
      <CardContent className="gap-3">
        <DetailRow label={t("detail.reason")} value={t(`reasons.${dispute.reasonCode}`)} />
        {showOpener ? (
          <DetailRow label={t("admin.openedBy")} value={dispute.openedByUserId} ltr />
        ) : null}
        <DetailRow
          label={t("detail.openedAt")}
          value={new Date(dispute.createdAt).toLocaleDateString()}
        />
        {dispute.dueAt ? (
          <DetailRow
            label={t("detail.dueAt")}
            value={new Date(dispute.dueAt).toLocaleDateString()}
          />
        ) : null}
        {dispute.resolutionNote ? (
          <DetailRow label={t("detail.resolutionNote")} value={dispute.resolutionNote} />
        ) : null}
        <Text className="text-sm text-muted-foreground">{t("detail.freezeNote")}</Text>
        {canEscalate ? (
          <Button
            variant="outline"
            className="self-start"
            disabled={pending}
            isLoading={pending}
            accessibilityLabel={t("detail.escalate")}
            onPress={onEscalate}
          >
            {t("detail.escalate")}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
