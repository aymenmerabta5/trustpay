"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { FraudAnalyticsModel } from "../use-fraud-analytics";
import { FraudInsightsSignals } from "./fraud-insights-signals";
import { FraudInsightsSummary } from "./fraud-insights-summary";
import { FraudTrendTooltip } from "./fraud-trend-tooltip";

const SERIES = [
  { key: "allow", color: "var(--success)" },
  { key: "challenge", color: "var(--chart-2)" },
  { key: "hold", color: "var(--warning)" },
  { key: "block", color: "var(--destructive)" },
] as const;

function formatDay(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00.000Z`));
}

export function FraudInsights({
  data,
  pending,
  errorText,
}: FraudAnalyticsModel): React.JSX.Element {
  const t = useTranslations("risk");
  const locale = useLocale();
  const total = data?.totals.total ?? 0;
  const hasActivity = total > 0;

  return (
    <Card className="min-w-0">
      <CardHeader className="gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <CardTitle as="h2">{t("fraud.analytics.title")}</CardTitle>
            <CardDescription>{t("fraud.analytics.description")}</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            {SERIES.map((series) => (
              <span key={series.key} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="size-2 rounded-sm"
                  style={{ backgroundColor: series.color }}
                />
                {t(`fraud.decisions.${series.key}`)}
              </span>
            ))}
          </div>
        </div>
        {pending ? (
          <div className="flex flex-col gap-4" aria-busy="true">
            <span role="status" className="sr-only">
              {t("common.loading")}
            </span>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="rounded-lg border border-border bg-muted/30 p-3">
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="mt-2 h-6 w-20" />
                </div>
              ))}
            </dl>
            <Skeleton className="h-44 w-full" />
          </div>
        ) : errorText ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{errorText}</p>
        ) : (
          <>
            <FraudInsightsSummary totals={data?.totals} />
            <FraudInsightsSignals
              challengeOutcomes={data?.challengeOutcomes}
              topReasons={data?.topReasons}
            />
            {!hasActivity || !data ? (
              <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-border text-center text-sm text-muted-foreground">
                {t("fraud.analytics.empty")}
              </div>
            ) : (
              <div className="h-44 w-full" role="img" aria-label={t("fraud.analytics.trendTitle")}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.series} margin={{ top: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                    <XAxis
                      dataKey="date"
                      tickLine={false}
                      axisLine={false}
                      minTickGap={28}
                      tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                      tickFormatter={(value: string) => formatDay(value, locale)}
                    />
                    <YAxis
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                    />
                    <Tooltip
                      cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                      content={(props) => <FraudTrendTooltip {...props} />}
                    />
                    {SERIES.map((series) => (
                      <Bar
                        key={series.key}
                        dataKey={series.key}
                        name={t(`fraud.decisions.${series.key}`)}
                        stackId="decisions"
                        fill={series.color}
                        maxBarSize={32}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </>
        )}
      </CardHeader>
    </Card>
  );
}
