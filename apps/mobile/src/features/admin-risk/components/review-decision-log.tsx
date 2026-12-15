import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/text";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import { dispositionKey, formatEventTime, queueActionKey } from "../model";
import type { AnalystDecision } from "../types";

/** Append-only decision history for one queue item, including the hash chain. */
export function ReviewDecisionLog({
  t,
  locale,
  decisions,
  decisionsLoading,
}: {
  t: AdminNativeTranslate;
  locale: string;
  decisions: readonly AnalystDecision[];
  decisionsLoading: boolean;
}): React.JSX.Element {
  return (
    <View className="gap-2">
      <Text className="text-xs font-medium text-muted-foreground">
        {t("queue.decisionLogTitle")}
      </Text>
      {decisionsLoading ? (
        <Text className="text-sm text-muted-foreground">{t("common.loading")}</Text>
      ) : decisions.length === 0 ? (
        <Text className="text-sm text-muted-foreground">{t("queue.decisionLogEmpty")}</Text>
      ) : (
        <View className="gap-2">
          {decisions.map((entry) => (
            <View key={entry.id} className="gap-1 border-b border-border pb-2">
              <View className="flex-row flex-wrap items-center gap-2">
                <Badge variant="outline">{t(queueActionKey(entry.action))}</Badge>
                <Text className="text-xs text-muted-foreground">
                  {t("queue.actor")}: {entry.actorType} · {entry.actorId}
                </Text>
              </View>
              <Text className="text-xs text-muted-foreground">
                {formatEventTime(entry.occurredAt, locale)}
              </Text>
              {entry.dispositionAfter ? (
                <Text className="text-xs text-muted-foreground">
                  {t(dispositionKey(entry.dispositionAfter))}
                  {entry.reasonCodes?.length ? ` · ${entry.reasonCodes.join(", ")}` : ""}
                </Text>
              ) : null}
              {entry.entryHash ? (
                <Text selectable className="text-xs text-muted-foreground">
                  {entry.entryHash}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
