"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import type { FraudAnalyticsModel } from "../use-fraud-analytics";

type AnalyticsData = NonNullable<FraudAnalyticsModel["data"]>;

const EMPTY_OUTCOMES: AnalyticsData["challengeOutcomes"] = {
  pending: 0,
  consumed: 0,
  expired: 0,
  locked: 0,
};

/** Challenge outcomes and top decline reasons for the risk analytics card. */
export function FraudInsightsSignals({
  challengeOutcomes = EMPTY_OUTCOMES,
  topReasons = [],
}: Partial<Pick<AnalyticsData, "challengeOutcomes" | "topReasons">>): React.JSX.Element {
  const t = useTranslations("risk");
  const locale = useLocale();
  const outcomes = [
    ["challengePending", challengeOutcomes.pending],
    ["challengeConsumed", challengeOutcomes.consumed],
    ["challengeExpired", challengeOutcomes.expired],
    ["challengeLocked", challengeOutcomes.locked],
  ] as const;

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <section className="rounded-lg border border-border bg-muted/30 p-3">
        <h3 className="text-xs font-medium text-muted-foreground">
          {t("insights.challengeOutcomes")}
        </h3>
        <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {outcomes.map(([key, value]) => (
            <div key={key} className="inline-flex items-baseline gap-1.5">
              <dt className="text-xs text-muted-foreground">{t(`insights.${key}`)}</dt>
              <dd className="text-sm font-semibold tabular-nums">
                {new Intl.NumberFormat(locale).format(value)}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="rounded-lg border border-border bg-muted/30 p-3">
        <h3 className="text-xs font-medium text-muted-foreground">{t("insights.topReasons")}</h3>
        {topReasons.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">{t("insights.noReasons")}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1">
            {topReasons.map((entry) => (
              <li key={entry.reason} className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 truncate text-muted-foreground">{entry.reason}</span>
                <span className="shrink-0 font-semibold tabular-nums">
                  {new Intl.NumberFormat(locale).format(entry.count)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
