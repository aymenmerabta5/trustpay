import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { LoadingBlock } from "@/features/admin-users/components/admin-ui";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import {
  dispositionKey,
  formatAnalystScore,
  formatAnalystTime,
  queueActionKey,
} from "../analyst-model";
import type { AnalystDecisionRecord } from "../types";

export function AnalystDecisionLog({
  t,
  locale,
  decisions,
  isLoading,
  errorText,
}: {
  t: AdminNativeTranslate;
  locale: string;
  decisions: readonly AnalystDecisionRecord[];
  isLoading: boolean;
  errorText: string | null;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("analystQueue.decisionLogTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-2">
        {errorText ? (
          <Text accessibilityRole="alert" className="text-sm text-destructive">
            {errorText}
          </Text>
        ) : null}
        {isLoading ? <LoadingBlock label={t("common.loading")} /> : null}
        {!isLoading && !errorText && decisions.length === 0 ? (
          <Text className="text-sm text-muted-foreground">
            {t("analystQueue.decisionLogEmpty")}
          </Text>
        ) : null}
        {decisions.map((entry) => (
          <View key={entry.id} className="gap-1 border-b border-border py-2">
            <View className="flex-row flex-wrap items-center gap-2">
              <Badge variant="outline">{t(queueActionKey(entry.action))}</Badge>
              <Text className="text-xs text-muted-foreground">
                {t("analystQueue.actor")}: {entry.actorType} · {entry.actorId}
              </Text>
              <Text className="ms-auto text-xs text-muted-foreground">
                {formatAnalystTime(entry.occurredAt, locale)}
              </Text>
            </View>
            <View className="flex-row flex-wrap items-center gap-2">
              <Text className="text-xs text-muted-foreground">
                {t("analystQueue.before")}:{" "}
                {entry.dispositionBefore ? t(dispositionKey(entry.dispositionBefore)) : "—"}
              </Text>
              <Text className="text-xs text-muted-foreground">
                {t("analystQueue.after")}:{" "}
                {entry.dispositionAfter ? t(dispositionKey(entry.dispositionAfter)) : "—"}
              </Text>
              <Text className="text-xs text-muted-foreground">
                {t("analystQueue.score")}: {formatAnalystScore(entry.scoreSnapshot)}
              </Text>
            </View>
            {entry.reasonCodes && entry.reasonCodes.length > 0 ? (
              <Text className="text-xs text-muted-foreground">{entry.reasonCodes.join(", ")}</Text>
            ) : null}
          </View>
        ))}
      </CardContent>
    </Card>
  );
}
