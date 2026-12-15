"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatRatePercent } from "../model";
import { FraudMetricsHuman } from "./fraud-metrics-human";
import { FraudMetricsMaturity } from "./fraud-metrics-maturity";
import { FraudMetricsMoney } from "./fraud-metrics-money";
import { FraudMetricsQueue } from "./fraud-metrics-queue";
import { FraudMetricsSkeleton } from "./fraud-loading";
import { MetricTile } from "./metric-tile";
import type { FraudMetricsViewProps } from "../use-fraud-metrics";

export function FraudMetricsView({
  translate,
  locale,
  metrics,
  isLoading,
  errorText,
  retry,
}: FraudMetricsViewProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{translate("metrics.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{translate("metrics.description")}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {errorText ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{translate("metrics.errorTitle")}</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3">
              <span>{errorText}</span>
              <Button type="button" variant="outline" size="sm" onClick={retry}>
                {translate("common.retry")}
              </Button>
            </AlertDescription>
          </Alert>
        ) : isLoading || !metrics ? (
          <FraudMetricsSkeleton translate={translate} />
        ) : (
          <>
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{translate("metrics.assessments")}</h3>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MetricTile
                  label={translate("metrics.assessments")}
                  value={metrics.assessments.total}
                />
                <MetricTile
                  label={translate("metrics.approve")}
                  value={metrics.assessments.approve}
                />
                <MetricTile
                  label={translate("metrics.review")}
                  value={metrics.assessments.review}
                />
                <MetricTile label={translate("metrics.block")} value={metrics.assessments.block} />
                <MetricTile
                  label={translate("metrics.approveRate")}
                  value={formatRatePercent(metrics.assessments.approveRate)}
                />
                <MetricTile
                  label={translate("metrics.reviewRate")}
                  value={formatRatePercent(metrics.assessments.reviewRate)}
                />
                <MetricTile
                  label={translate("metrics.blockRate")}
                  value={formatRatePercent(metrics.assessments.blockRate)}
                />
              </dl>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{translate("metrics.frictionTitle")}</h3>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <MetricTile
                  label={translate("metrics.challenge")}
                  value={metrics.assessments.challenge}
                />
                <MetricTile label={translate("metrics.hold")} value={metrics.assessments.hold} />
                <MetricTile
                  label={translate("metrics.frictionRate")}
                  value={formatRatePercent(metrics.assessments.frictionRate)}
                />
              </dl>
            </section>

            <FraudMetricsQueue
              translate={translate}
              queue={metrics.queue}
              pendingReview={metrics.pendingReview}
            />

            <FraudMetricsHuman
              translate={translate}
              human={metrics.human}
              simulated={metrics.simulated}
              falseAlarms={metrics.falseAlarms}
            />

            <FraudMetricsMaturity translate={translate} labelMaturity={metrics.labelMaturity} />

            <FraudMetricsMoney
              translate={translate}
              locale={locale}
              rows={metrics.money.byCurrency}
            />

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{translate("metrics.benchmarkTitle")}</h3>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MetricTile
                  label={translate("metrics.prAuc")}
                  value={metrics.modelBenchmark.publishedTestPrAuc.toFixed(5)}
                />
                <MetricTile
                  label={translate("metrics.rocAuc")}
                  value={metrics.modelBenchmark.publishedTestAuc.toFixed(5)}
                />
                <MetricTile
                  label={translate("metrics.refitPrAuc")}
                  value={metrics.modelBenchmark.refitTestPrAuc.toFixed(5)}
                />
                <MetricTile
                  label={translate("metrics.noScenarioPrAuc")}
                  value={metrics.modelBenchmark.noScenarioTestPrAuc.toFixed(5)}
                />
              </dl>
              <p className="text-xs text-muted-foreground">{translate("metrics.caveat")}</p>
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
}
