"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import type { FraudAnalyticsModel } from "../use-fraud-analytics";

type AnalyticsTotals = NonNullable<FraudAnalyticsModel["data"]>["totals"];

const EMPTY_TOTALS: AnalyticsTotals = {
  total: 0,
  allow: 0,
  challenge: 0,
  hold: 0,
  block: 0,
  pendingReview: 0,
};

/** Headline decision totals for the risk analytics card. */
export function FraudInsightsSummary({
  totals = EMPTY_TOTALS,
}: {
  totals?: AnalyticsTotals;
}): React.JSX.Element {
  const t = useTranslations("risk");
  const locale = useLocale();
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {[
        ["evaluations", totals.total],
        ["blocked", totals.block],
        ["held", totals.hold],
        ["pendingReview", totals.pendingReview],
      ].map(([key, value]) => (
        <div key={String(key)} className="rounded-lg border border-border bg-muted/30 p-3">
          <dt className="text-xs text-muted-foreground">{t(`fraud.analytics.${String(key)}`)}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">
            {new Intl.NumberFormat(locale).format(Number(value))}
          </dd>
        </div>
      ))}
    </dl>
  );
}
