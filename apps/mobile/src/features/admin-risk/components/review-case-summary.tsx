import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/text";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import { dispositionKey, queueDecisionKey, queueStatusKey } from "../model";
import type { AnalystQueueItem } from "../types";
import { ReviewCaseFacts } from "./review-case-facts";

/** Snapshot of one flagged payment: decision, queue fields and explanations. */
export function ReviewCaseSummary({
  t,
  locale,
  selected,
}: {
  t: AdminNativeTranslate;
  locale: string;
  selected: AnalystQueueItem;
}): React.JSX.Element {
  const outcome =
    selected.dispositionSource === "simulated"
      ? t("queue.finalLabel.simulated")
      : selected.finalLabel === 1
        ? t("queue.finalLabel.confirmed")
        : selected.finalLabel === 0
          ? t("queue.finalLabel.legitimate")
          : t("queue.finalLabel.open");
  return (
    <View className="gap-3">
      <View className="flex-row flex-wrap items-center gap-2">
        <Badge variant={selected.decision === "block" ? "destructive" : "secondary"}>
          {t(queueDecisionKey(selected.decision))}
        </Badge>
        <Badge variant="outline">{t(queueStatusKey(selected.status))}</Badge>
        {selected.disposition ? (
          <Badge variant="outline">
            {t(dispositionKey(selected.disposition))}
            {selected.dispositionSource === "simulated" ? " · SIM" : ""}
          </Badge>
        ) : null}
      </View>
      <ReviewCaseFacts t={t} locale={locale} selected={selected} outcome={outcome} />
      {selected.explanations.length > 0 ? (
        <View className="gap-1.5">
          {selected.explanations.map((line, index) => (
            <View key={index} className="flex-row gap-2">
              <Text className="text-sm text-muted-foreground">•</Text>
              <Text className="flex-1 text-sm">{line}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
