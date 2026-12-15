"use client";

import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatHours, formatRatePercent, formatRiskMoney } from "../model";
import { FraudMetricsSkeleton } from "./fraud-loading";
import { MetricTile } from "./metric-tile";
import type { DisputeMetricsViewProps } from "../use-dispute-metrics";

/**
 * Buyer-protection dispute KPIs. Amounts are integer minor units, grouped per
 * currency and never summed across currencies.
 */
export function DisputeMetricsPanel({
  translate,
  locale,
  metrics,
  isLoading,
  errorText,
  retry,
}: DisputeMetricsViewProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{translate("disputes.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {translate("disputes.description", { days: metrics?.windowDays ?? 30 })}
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {errorText ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{translate("disputes.errorTitle")}</AlertTitle>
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
              <h3 className="text-sm font-medium">{translate("disputes.totalsTitle")}</h3>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <MetricTile label={translate("disputes.total")} value={metrics.totals.total} />
                <MetricTile label={translate("disputes.open")} value={metrics.totals.open} />
                <MetricTile
                  label={translate("disputes.underReview")}
                  value={metrics.totals.underReview}
                />
                <MetricTile
                  label={translate("disputes.resolved")}
                  value={metrics.totals.resolved}
                />
                <MetricTile
                  label={translate("disputes.withdrawn")}
                  value={metrics.totals.withdrawn}
                />
                <MetricTile label={translate("disputes.overdue")} value={metrics.totals.overdue} />
              </dl>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{translate("disputes.resolutionsTitle")}</h3>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <MetricTile
                  label={translate("disputes.buyerWinRate")}
                  value={formatRatePercent(metrics.resolutions.buyerWinRate)}
                />
                <MetricTile
                  label={translate("disputes.avgResolutionHours")}
                  value={formatHours(metrics.avgResolutionHours)}
                  hint={translate("disputes.hoursHint")}
                />
              </dl>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{translate("disputes.reasonMixTitle")}</h3>
              {metrics.reasonMix.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {translate("disputes.reasonMixEmpty")}
                </p>
              ) : (
                <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
                  {metrics.reasonMix.map((entry) => (
                    <li
                      key={entry.reasonCode}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                    >
                      <code dir="ltr" className="text-xs">
                        {entry.reasonCode}
                      </code>
                      <span className="tabular-nums">{entry.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{translate("disputes.byCurrencyTitle")}</h3>
              {metrics.byCurrency.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {translate("disputes.byCurrencyEmpty")}
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {metrics.byCurrency.map((row) => (
                    <div key={row.currency} className="flex flex-col gap-2">
                      <p className="text-sm font-semibold">{row.currency}</p>
                      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <MetricTile
                          label={translate("disputes.disputedAmount")}
                          value={formatRiskMoney(row.disputedAmountMinor, row.currency, locale)}
                        />
                        <MetricTile
                          label={translate("disputes.openAmount")}
                          value={formatRiskMoney(row.openAmountMinor, row.currency, locale)}
                        />
                        <MetricTile
                          label={translate("disputes.resolvedAmount")}
                          value={formatRiskMoney(row.resolvedAmountMinor, row.currency, locale)}
                        />
                      </dl>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
}
