import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/text";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import {
  amountBandKey,
  analystOutcomeKey,
  costActionKey,
  costActionVariant,
  dispositionKey,
  dispositionVariant,
  formatAnalystAmount,
  formatAnalystExpectedLoss,
  formatAnalystScore,
  formatAnalystThresholds,
  formatAnalystTime,
  queueDecisionKey,
  queueDecisionVariant,
  queueStatusKey,
  queueStatusVariant,
} from "../analyst-model";
import type { AnalystQueueItem } from "../types";

export function AnalystCaseEvidence({
  t,
  locale,
  selected,
}: {
  t: AdminNativeTranslate;
  locale: string;
  selected: AnalystQueueItem;
}): React.JSX.Element {
  const rows: readonly { label: string; value: string; dense?: boolean }[] = [
    { label: t("analystQueue.score"), value: formatAnalystScore(selected.score) },
    { label: t("analystQueue.priority"), value: String(selected.priority) },
    {
      label: t("analystQueue.amount"),
      value: formatAnalystAmount(selected.amountMinor, selected.currency, locale) ?? "—",
    },
    { label: t("analystQueue.payer"), value: selected.payerUserId ?? "—", dense: true },
    { label: t("analystQueue.merchant"), value: selected.merchantId ?? "—", dense: true },
    { label: t("analystQueue.device"), value: selected.deviceId ?? "—", dense: true },
    { label: t("analystQueue.ipAddress"), value: selected.ipAddress ?? "—", dense: true },
    {
      label: t("analystQueue.thresholds"),
      value: formatAnalystThresholds(selected.thresholdReview, selected.thresholdBlock) ?? "—",
    },
    {
      label: t("analystQueue.costAction"),
      value: selected.recommendedAction ? t(costActionKey(selected.recommendedAction)) : "—",
    },
    {
      label: t("analystQueue.costAmountBand"),
      value: selected.amountBand ? t(amountBandKey(selected.amountBand)) : "—",
    },
    {
      label: t("analystQueue.costExpectedLoss"),
      value: formatAnalystExpectedLoss(selected.expectedLossMinor, locale) ?? "—",
    },
    { label: t("analystQueue.environment"), value: selected.environment },
    {
      label: t("analystQueue.assignedTo"),
      value: selected.assignedAnalystId ?? t("analystQueue.unassigned"),
      dense: true,
    },
    { label: t("analystQueue.flaggedAt"), value: formatAnalystTime(selected.flaggedAt, locale) },
    { label: t("analystQueue.slaDue"), value: formatAnalystTime(selected.slaDueAt, locale) },
    { label: t("analystQueue.outcome"), value: t(analystOutcomeKey(selected)) },
  ];

  return (
    <>
      <View className="flex-row flex-wrap items-center gap-2">
        <Badge variant={queueDecisionVariant(selected.decision)}>
          {t(queueDecisionKey(selected.decision))}
        </Badge>
        {selected.recommendedAction ? (
          <Badge variant={costActionVariant(selected.recommendedAction)}>
            {t(costActionKey(selected.recommendedAction))}
          </Badge>
        ) : null}
        <Badge variant={queueStatusVariant(selected.status)}>
          {t(queueStatusKey(selected.status))}
        </Badge>
        {selected.disposition ? (
          <Badge variant={dispositionVariant(selected.disposition)}>
            {t(dispositionKey(selected.disposition))}
            {selected.dispositionSource === "simulated"
              ? ` · ${t("analystQueue.simulatedShort")}`
              : ""}
          </Badge>
        ) : null}
      </View>

      <View className="gap-2">
        {rows.map((row) => (
          <View key={row.label} className="flex-row items-start justify-between gap-3">
            <Text className="text-sm text-muted-foreground">{row.label}</Text>
            <Text
              selectable={row.dense}
              className={row.dense ? "flex-1 text-end text-xs" : "flex-1 text-end text-sm"}
            >
              {row.value}
            </Text>
          </View>
        ))}
      </View>
    </>
  );
}
