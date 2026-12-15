import type * as React from "react";
import { View } from "react-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { LoadError, LoadingBlock } from "@/features/admin-users/components/admin-ui";
import type { FraudMetricsModel } from "../use-fraud-metrics";

function Tile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}): React.JSX.Element {
  return (
    <View className="min-w-[45%] flex-1 gap-1 rounded-lg border border-border bg-muted/30 p-3">
      <Text className="text-xs text-muted-foreground">{label}</Text>
      <Text className="text-xl font-semibold">{value}</Text>
      {hint ? <Text className="text-xs text-muted-foreground">{hint}</Text> : null}
    </View>
  );
}

function SectionTitle({ children }: { children: string }): React.JSX.Element {
  return <Text className="text-sm font-medium">{children}</Text>;
}

function rate(value: number | null): string {
  return value === null ? "—" : `${(value * 100).toFixed(1)}%`;
}

/** Model flags over the last 30 days, separated from human dispositions. */
export function FraudMetrics({ model }: { model: FraudMetricsModel }): React.JSX.Element {
  const { t, metrics } = model;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("fraudMetrics.title")}</CardTitle>
        <CardDescription>{t("fraudMetrics.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-5">
        {model.errorText ? (
          <LoadError
            title={t("fraudMetrics.errorTitle")}
            message={model.errorText}
            retryLabel={t("common.retry")}
            onRetry={model.retry}
            pending={model.isLoading}
          />
        ) : null}
        {model.isLoading || !metrics ? (
          <LoadingBlock label={t("common.loading")} />
        ) : (
          <>
            <View className="gap-2">
              <SectionTitle>{t("fraudMetrics.assessments")}</SectionTitle>
              <View className="flex-row flex-wrap gap-2">
                <Tile label={t("fraudMetrics.assessments")} value={metrics.assessments.total} />
                <Tile label={t("fraudMetrics.approve")} value={metrics.assessments.approve} />
                <Tile label={t("fraudMetrics.review")} value={metrics.assessments.review} />
                <Tile label={t("fraudMetrics.block")} value={metrics.assessments.block} />
              </View>
            </View>

            <View className="gap-2">
              <SectionTitle>{t("queue.title")}</SectionTitle>
              <View className="flex-row flex-wrap gap-2">
                <Tile label={t("fraudMetrics.openQueue")} value={metrics.queue.open} />
                <Tile label={t("fraudMetrics.pendingReview")} value={metrics.pendingReview} />
                <Tile label={t("fraudMetrics.decided")} value={metrics.queue.decided} />
                <Tile label={t("fraudMetrics.escalated")} value={metrics.queue.escalated} />
                <Tile
                  label={t("fraudMetrics.oldestOpen")}
                  value={metrics.queue.oldestOpenAgeHours ?? "—"}
                  hint={t("fraudMetrics.hoursHint")}
                />
              </View>
            </View>

            <View className="gap-2">
              <SectionTitle>{t("fraudMetrics.humanOnly")}</SectionTitle>
              <View className="flex-row flex-wrap gap-2">
                <Tile
                  label={t("fraudMetrics.confirmedFraud")}
                  value={metrics.human.confirmedFraud}
                />
                <Tile label={t("fraudMetrics.legitimate")} value={metrics.human.legitimate} />
                <Tile label={t("fraudMetrics.falseAlarms")} value={metrics.falseAlarms} />
                <Tile
                  label={t("fraudMetrics.precision")}
                  value={rate(metrics.human.precisionAtReview)}
                />
                <Tile
                  label={t("fraudMetrics.confirmationRate")}
                  value={rate(metrics.human.confirmationRate)}
                />
              </View>
              <Text className="text-xs text-muted-foreground">
                {t("fraudMetrics.simulatedOnly")}: {metrics.simulated.confirmedFraud} /{" "}
                {metrics.simulated.legitimate} / {metrics.simulated.escalated}
              </Text>
            </View>

            <View className="gap-2">
              <SectionTitle>{t("fraudMetrics.benchmarkTitle")}</SectionTitle>
              <View className="flex-row flex-wrap gap-2">
                <Tile
                  label={t("fraudMetrics.prAuc")}
                  value={metrics.modelBenchmark.publishedTestPrAuc.toFixed(5)}
                />
                <Tile
                  label={t("fraudMetrics.rocAuc")}
                  value={metrics.modelBenchmark.publishedTestAuc.toFixed(5)}
                />
                <Tile
                  label={t("fraudMetrics.refitPrAuc")}
                  value={metrics.modelBenchmark.refitTestPrAuc.toFixed(5)}
                />
                <Tile
                  label={t("fraudMetrics.noScenarioPrAuc")}
                  value={metrics.modelBenchmark.noScenarioTestPrAuc.toFixed(5)}
                />
              </View>
              <Text className="text-xs text-muted-foreground">{t("fraudMetrics.caveat")}</Text>
            </View>
          </>
        )}
      </CardContent>
    </Card>
  );
}
