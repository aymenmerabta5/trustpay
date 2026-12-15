import type * as React from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import { amountBandKey, costActionKey, formatEventTime, formatRiskAmount } from "../model";
import type { AnalystQueueItem } from "../types";

function Row({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <View className="flex-row items-start justify-between gap-3">
      <Text className="text-sm text-muted-foreground">{label}</Text>
      <View className="flex-1 items-end">{children}</View>
    </View>
  );
}

/** Snapshot rows of one flagged payment: score, economics, signals and SLA. */
export function ReviewCaseFacts({
  t,
  locale,
  selected,
  outcome,
}: {
  t: AdminNativeTranslate;
  locale: string;
  selected: AnalystQueueItem;
  outcome: string;
}): React.JSX.Element {
  const amount =
    selected.amountMinor !== null && selected.currency
      ? formatRiskAmount({ amountMinor: selected.amountMinor, currency: selected.currency }, locale)
      : null;
  const thresholds =
    selected.thresholdReview !== null && selected.thresholdBlock !== null
      ? `${selected.thresholdReview.toFixed(3)} / ${selected.thresholdBlock.toFixed(3)}`
      : null;
  const expectedLoss =
    selected.expectedLossMinor !== null
      ? formatRiskAmount({ amountMinor: selected.expectedLossMinor, currency: "DZD" }, locale)
      : null;
  const evidence = (value: string | null): string => value ?? "—";

  return (
    <View className="gap-1.5">
      <Row label={t("queue.score")}>
        <Text>{selected.score !== null ? selected.score.toFixed(4) : "—"}</Text>
      </Row>
      <Row label={t("queue.priority")}>
        <Text>{selected.priority}</Text>
      </Row>
      <Row label={t("queue.assignedTo")}>
        <Text selectable className="text-end text-xs">
          {selected.assignedAnalystId ?? t("queue.unassigned")}
        </Text>
      </Row>
      <Row label={t("queue.environment")}>
        <Text className="text-sm">{selected.environment}</Text>
      </Row>
      <Row label={t("queue.modelVersion")}>
        <Text selectable className="text-end text-xs">
          {selected.modelVersion ?? "—"}
        </Text>
      </Row>
      <Row label={t("analystQueue.amount")}>
        <Text className="text-sm">{amount ?? "—"}</Text>
      </Row>
      <Row label={t("analystQueue.thresholds")}>
        <Text className="text-sm">{thresholds ?? "—"}</Text>
      </Row>
      <Row label={t("analystQueue.costAction")}>
        <Text className="text-sm">
          {selected.recommendedAction ? t(costActionKey(selected.recommendedAction)) : "—"}
        </Text>
      </Row>
      <Row label={t("analystQueue.costAmountBand")}>
        <Text className="text-sm">
          {selected.amountBand ? t(amountBandKey(selected.amountBand)) : "—"}
        </Text>
      </Row>
      <Row label={t("analystQueue.costExpectedLoss")}>
        <Text className="text-sm">{expectedLoss ?? "—"}</Text>
      </Row>
      <Row label={t("analystQueue.payer")}>
        <Text selectable className="text-end text-xs">
          {evidence(selected.payerUserId)}
        </Text>
      </Row>
      <Row label={t("analystQueue.merchant")}>
        <Text selectable className="text-end text-xs">
          {evidence(selected.merchantId)}
        </Text>
      </Row>
      <Row label={t("analystQueue.device")}>
        <Text selectable className="text-end text-xs">
          {evidence(selected.deviceId)}
        </Text>
      </Row>
      <Row label={t("analystQueue.ipAddress")}>
        <Text selectable className="text-end text-xs">
          {evidence(selected.ipAddress)}
        </Text>
      </Row>
      <Row label={t("queue.slaDue")}>
        <Text className="text-sm">
          {selected.slaDueAt ? formatEventTime(selected.slaDueAt, locale) : "—"}
        </Text>
      </Row>
      <Row label={t("queue.outcomeLabel")}>
        <Text className="text-end text-sm">{outcome}</Text>
      </Row>
    </View>
  );
}
