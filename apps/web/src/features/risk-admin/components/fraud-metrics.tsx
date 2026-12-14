"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { FraudMetricsViewProps } from "../use-fraud-metrics";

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
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function rate(value: number | null): string {
  return value === null ? "—" : `${(value * 100).toFixed(1)}%`;
}

export function FraudMetricsView({
  translate,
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
          <p role="status" className="text-sm text-muted-foreground">
            {translate("common.loading")}
          </p>
        ) : (
          <>
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{translate("metrics.assessments")}</h3>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Tile label={translate("metrics.assessments")} value={metrics.assessments.total} />
                <Tile label={translate("metrics.approve")} value={metrics.assessments.approve} />
                <Tile label={translate("metrics.review")} value={metrics.assessments.review} />
                <Tile label={translate("metrics.block")} value={metrics.assessments.block} />
              </dl>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{translate("queue.title")}</h3>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Tile label={translate("metrics.openQueue")} value={metrics.queue.open} />
                <Tile label={translate("metrics.pendingReview")} value={metrics.pendingReview} />
                <Tile label={translate("metrics.decided")} value={metrics.queue.decided} />
                <Tile label={translate("metrics.escalated")} value={metrics.queue.escalated} />
                <Tile
                  label={translate("metrics.oldestOpen")}
                  value={metrics.queue.oldestOpenAgeHours ?? "—"}
                  hint={translate("metrics.hoursHint")}
                />
              </dl>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{translate("metrics.humanOnly")}</h3>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                <Tile
                  label={translate("metrics.confirmedFraud")}
                  value={metrics.human.confirmedFraud}
                />
                <Tile label={translate("metrics.legitimate")} value={metrics.human.legitimate} />
                <Tile label={translate("metrics.falseAlarms")} value={metrics.falseAlarms} />
                <Tile
                  label={translate("metrics.precision")}
                  value={rate(metrics.human.precisionAtReview)}
                />
                <Tile
                  label={translate("metrics.confirmationRate")}
                  value={rate(metrics.human.confirmationRate)}
                />
              </dl>
              <p className="text-xs text-muted-foreground">
                {translate("metrics.simulatedOnly")}: {metrics.simulated.confirmedFraud} /{" "}
                {metrics.simulated.legitimate} / {metrics.simulated.escalated}
              </p>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{translate("metrics.benchmarkTitle")}</h3>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Tile
                  label={translate("metrics.prAuc")}
                  value={metrics.modelBenchmark.publishedTestPrAuc.toFixed(5)}
                />
                <Tile
                  label={translate("metrics.rocAuc")}
                  value={metrics.modelBenchmark.publishedTestAuc.toFixed(5)}
                />
                <Tile
                  label={translate("metrics.refitPrAuc")}
                  value={metrics.modelBenchmark.refitTestPrAuc.toFixed(5)}
                />
                <Tile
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
