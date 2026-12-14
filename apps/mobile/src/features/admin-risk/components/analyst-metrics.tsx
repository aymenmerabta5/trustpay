import type * as React from "react";
import { View } from "react-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { EmptyState, LoadError, LoadingBlock } from "@/features/admin-users/components/admin-ui";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import { formatAnalystRate } from "../analyst-model";
import type { FraudMetrics } from "../types";

export function AnalystMetrics({
  t,
  metrics,
  isLoading,
  errorText,
  onRetry,
}: {
  t: AdminNativeTranslate;
  metrics: FraudMetrics | null;
  isLoading: boolean;
  errorText: string | null;
  onRetry: () => void;
}): React.JSX.Element {
  const stats = metrics
    ? [
        {
          key: "assessments",
          label: t("analystQueue.assessments"),
          value: String(metrics.assessments.total),
        },
        {
          key: "flagged",
          label: t("analystQueue.flagged"),
          value: String(metrics.assessments.review + metrics.assessments.block),
        },
        {
          key: "confirmedFraud",
          label: t("analystQueue.confirmedFraud"),
          value: String(metrics.human.confirmedFraud),
        },
        {
          key: "falseAlarms",
          label: t("analystQueue.falseAlarms"),
          value: String(metrics.falseAlarms),
        },
        {
          key: "escalated",
          label: t("analystQueue.escalated"),
          value: String(metrics.queue.escalated),
        },
        {
          key: "pendingReview",
          label: t("analystQueue.pendingReview"),
          value: String(metrics.pendingReview),
        },
        {
          key: "precision",
          label: t("analystQueue.precision"),
          value: formatAnalystRate(metrics.human.precisionAtReview),
        },
      ]
    : [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("analystQueue.metricsTitle")}</CardTitle>
        <CardDescription>{t("analystQueue.metricsDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        {errorText ? (
          <LoadError
            title={t("analystQueue.metricsErrorTitle")}
            message={errorText}
            retryLabel={t("common.retry")}
            onRetry={onRetry}
          />
        ) : null}
        {isLoading && !metrics ? <LoadingBlock label={t("common.loading")} /> : null}
        {!isLoading && !errorText && !metrics ? (
          <EmptyState title={t("analystQueue.metricsEmpty")} />
        ) : null}
        {metrics ? (
          <>
            <View className="flex-row flex-wrap gap-2">
              {stats.map((stat) => (
                <View
                  key={stat.key}
                  className="min-w-[45%] flex-1 gap-1 rounded-lg border border-border bg-muted/30 p-3"
                >
                  <Text className="text-xs text-muted-foreground">{stat.label}</Text>
                  <Text className="text-lg font-semibold">{stat.value}</Text>
                </View>
              ))}
            </View>
            <Text className="text-xs text-muted-foreground">
              {t("analystQueue.simulatedLabel")}: {metrics.simulated.confirmedFraud} /{" "}
              {metrics.simulated.legitimate} / {metrics.simulated.escalated} ·{" "}
              {t("analystQueue.simulatedHint")}
            </Text>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
