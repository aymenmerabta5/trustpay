import type * as React from "react";
import { Pressable, View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/text";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import {
  costActionKey,
  costActionVariant,
  formatAnalystAmount,
  formatAnalystExpectedLoss,
  formatAnalystScore,
  formatAnalystTime,
  queueDecisionKey,
  queueDecisionVariant,
  queueStatusKey,
  queueStatusVariant,
} from "../analyst-model";
import type { AnalystQueueItem } from "../types";

export function AnalystQueueRow({
  item,
  locale,
  t,
  selected,
  onPress,
}: {
  item: AnalystQueueItem;
  locale: string;
  t: AdminNativeTranslate;
  selected: boolean;
  onPress: () => void;
}): React.JSX.Element {
  const amount = formatAnalystAmount(item.amountMinor, item.currency, locale);
  const statusLabel = t(queueStatusKey(item.status));
  const expectedLoss = formatAnalystExpectedLoss(item.expectedLossMinor, locale);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${t(queueDecisionKey(item.decision))} · ${item.recommendedAction ? t(costActionKey(item.recommendedAction)) : statusLabel} · ${item.txnId}`}
      accessibilityHint={t("analystQueue.selectHint")}
      onPress={onPress}
      className={
        selected
          ? "gap-1.5 rounded-lg border border-primary bg-muted p-3"
          : "gap-1.5 rounded-lg border border-border p-3"
      }
    >
      <View className="flex-row flex-wrap items-center gap-2">
        <Badge variant={queueDecisionVariant(item.decision)}>
          {t(queueDecisionKey(item.decision))}
        </Badge>
        {item.recommendedAction ? (
          <Badge variant={costActionVariant(item.recommendedAction)}>
            {t(costActionKey(item.recommendedAction))}
          </Badge>
        ) : null}
        <Badge variant={queueStatusVariant(item.status)}>{statusLabel}</Badge>
        <Text className="text-sm font-medium">
          {t("analystQueue.score")}: {formatAnalystScore(item.score)}
        </Text>
      </View>
      <View className="flex-row flex-wrap items-center gap-2">
        <Text className="text-sm">{amount ?? "—"}</Text>
        {expectedLoss ? (
          <Text className="text-xs text-muted-foreground">
            {t("analystQueue.costExpectedLoss")}: {expectedLoss}
          </Text>
        ) : null}
        <Text className="text-sm text-muted-foreground">
          {t("analystQueue.priority")}: {item.priority}
        </Text>
        <Text className="ms-auto text-xs text-muted-foreground">
          {formatAnalystTime(item.flaggedAt, locale)}
        </Text>
      </View>
      <Text numberOfLines={1} className="text-xs text-muted-foreground">
        {item.txnId}
      </Text>
    </Pressable>
  );
}
