import type * as React from "react";
import { Pressable, View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/text";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import { formatEventTime, dispositionKey, queueDecisionKey, queueStatusKey } from "../model";
import type { AnalystQueueItem } from "../types";

function decisionVariant(decision: string): "destructive" | "secondary" | "outline" {
  if (decision === "block") return "destructive";
  if (decision === "review") return "secondary";
  return "outline";
}

function dispositionVariant(disposition: string | null): "destructive" | "secondary" | "outline" {
  if (disposition === "confirmed_fraud") return "destructive";
  if (disposition === "legitimate") return "secondary";
  return "outline";
}

/** One selectable analyst queue entry: decision, status, score and disposition. */
export function QueueListItem({
  item,
  selected,
  t,
  locale,
  onSelect,
}: {
  item: AnalystQueueItem;
  selected: boolean;
  t: AdminNativeTranslate;
  locale: string;
  onSelect: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onSelect}
      className={
        selected
          ? "gap-2 rounded-lg border border-primary bg-muted p-3"
          : "gap-2 rounded-lg border border-border p-3"
      }
    >
      <View className="flex-row flex-wrap items-center gap-2">
        <Badge variant={decisionVariant(item.decision)}>{t(queueDecisionKey(item.decision))}</Badge>
        <Badge variant="outline">{t(queueStatusKey(item.status))}</Badge>
        {item.score !== null ? (
          <Text className="text-sm font-medium">
            {t("queue.score")}: {item.score.toFixed(4)}
          </Text>
        ) : null}
        {item.disposition ? (
          <Badge variant={dispositionVariant(item.disposition)}>
            {t(dispositionKey(item.disposition))}
            {item.dispositionSource === "simulated" ? " · SIM" : ""}
          </Badge>
        ) : null}
      </View>
      <View className="flex-row items-center justify-between gap-2">
        <Text numberOfLines={1} className="flex-1 text-sm text-muted-foreground">
          {item.txnId}
        </Text>
        <Text className="text-xs text-muted-foreground">
          {formatEventTime(item.flaggedAt, locale)}
        </Text>
      </View>
    </Pressable>
  );
}
