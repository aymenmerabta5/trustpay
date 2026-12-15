import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/text";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import { amountBandKey, costActionKey, formatDzdMajor, scorerDecisionKey } from "../model";
import type { ScoredPayment } from "../types";

function decisionVariant(decision: string): "destructive" | "secondary" | "outline" {
  if (decision === "block") return "destructive";
  if (decision === "review") return "secondary";
  return "outline";
}

function actionVariant(action: string): "destructive" | "secondary" | "outline" | "default" {
  if (action === "block") return "destructive";
  if (action === "hold" || action === "challenge") return "secondary";
  if (action === "review") return "outline";
  return "default";
}

function InfoRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <View className="flex-row items-start justify-between gap-3">
      <Text className="text-sm text-muted-foreground">{label}</Text>
      <View className="flex-1 items-end">{children}</View>
    </View>
  );
}

/** Decision badges, score, thresholds and expected-loss snapshot. */
export function FraudDecisionSummary({
  t,
  locale,
  result,
}: {
  t: AdminNativeTranslate;
  locale: string;
  result: ScoredPayment;
}): React.JSX.Element {
  const loss = result.expectedLoss;
  return (
    <>
      <View className="flex-row flex-wrap items-center gap-2">
        <Badge variant={decisionVariant(result.decision)}>
          {t(scorerDecisionKey(result.decision))}
        </Badge>
        <Badge variant={actionVariant(result.action)}>{t(costActionKey(result.action))}</Badge>
        <Text className="text-sm font-medium">
          {t("scorer.score")}: {result.score.toFixed(4)}
        </Text>
      </View>
      <View className="gap-1.5">
        <InfoRow label={t("scorer.thresholds")}>
          <Text className="text-sm">
            {result.thresholds.review.toFixed(3)} / {result.thresholds.block.toFixed(3)}
          </Text>
        </InfoRow>
        {result.amountBand ? (
          <InfoRow label={t("analystQueue.costAmountBand")}>
            <Text className="text-sm">{t(amountBandKey(result.amountBand))}</Text>
          </InfoRow>
        ) : null}
        {loss ? (
          <>
            <InfoRow label={t("analystQueue.costExpectedLoss")}>
              <Text className="text-sm">{formatDzdMajor(loss.chosenCostDzd, locale)}</Text>
            </InfoRow>
            <InfoRow label={t("analystQueue.costExpectedFraudLoss")}>
              <Text className="text-sm">{formatDzdMajor(loss.expectedFraudLossDzd, locale)}</Text>
            </InfoRow>
          </>
        ) : null}
      </View>
    </>
  );
}
