"use client";

import type * as React from "react";
import { formatRiskMoney } from "../model";
import { MetricTile } from "./metric-tile";
import type { RiskTranslate } from "../translations";
import type { FraudMetrics } from "../types";

/**
 * Money-weighted KPIs, one currency at a time. Amounts are integer minor
 * units and are never summed across currencies.
 */
export function FraudMetricsMoney({
  translate,
  locale,
  rows,
}: {
  translate: RiskTranslate;
  locale: string;
  rows: FraudMetrics["money"]["byCurrency"];
}): React.JSX.Element {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{translate("metrics.moneyTitle")}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{translate("metrics.moneyEmpty")}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {rows.map((row) => (
            <div key={row.currency} className="flex flex-col gap-2">
              <p className="text-sm font-semibold">{row.currency}</p>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                <MetricTile
                  label={translate("metrics.assessedVolume")}
                  value={formatRiskMoney(row.assessedVolumeMinor, row.currency, locale)}
                />
                <MetricTile
                  label={translate("metrics.blockedVolume")}
                  value={formatRiskMoney(row.blockedVolumeMinor, row.currency, locale)}
                />
                <MetricTile
                  label={translate("metrics.blockedLegitimate")}
                  value={formatRiskMoney(row.blockedLegitimateMinor, row.currency, locale)}
                />
                <MetricTile
                  label={translate("metrics.confirmedFraudVolume")}
                  value={formatRiskMoney(row.confirmedFraudMinor, row.currency, locale)}
                />
                <MetricTile
                  label={translate("metrics.expectedLoss")}
                  value={formatRiskMoney(row.expectedLossMinor, row.currency, locale)}
                />
              </dl>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
