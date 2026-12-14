"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AdminOverview } from "../queries";
import { formatChartDay, formatCompactWalletAmount } from "../model";
import { PerformanceTooltip } from "./performance-tooltip";

export function PerformanceChart({ data }: { data: AdminOverview }): React.JSX.Element {
  const t = useTranslations("adminInsights");
  const locale = useLocale();
  const hasActivity = data.series.some((point) => point.payments > 0 || point.fraud > 0);

  return (
    <Card className="min-w-0 lg:col-span-2">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <CardTitle as="h2">{t("performance.title")}</CardTitle>
            <CardDescription>{t("performance.description")}</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-sm bg-chart-1" aria-hidden />
              {t("performance.volume")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-sm bg-success" aria-hidden />
              {t("performance.fees")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-destructive" aria-hidden />
              {t("performance.fraud")}
            </span>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {!hasActivity ? (
          <div className="flex h-72 items-center justify-center rounded-lg border border-dashed border-border text-center text-sm text-muted-foreground">
            {t("performance.empty")}
          </div>
        ) : (
          <div className="h-72 w-full" role="img" aria-label={t("performance.title")}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data.series} margin={{ top: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  minTickGap={28}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                  tickFormatter={(value: string) => formatChartDay(value, locale)}
                />
                <YAxis
                  yAxisId="money"
                  tickLine={false}
                  axisLine={false}
                  width={70}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                  tickFormatter={(value: number) =>
                    formatCompactWalletAmount(value, data.currency, locale)
                  }
                />
                <YAxis
                  yAxisId="count"
                  orientation="right"
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  width={28}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                />
                <Tooltip
                  cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                  content={(props) => <PerformanceTooltip {...props} currency={data.currency} />}
                />
                <Bar
                  yAxisId="money"
                  dataKey="volumeMinor"
                  name={t("performance.volume")}
                  fill="var(--chart-1)"
                  maxBarSize={26}
                  radius={[4, 4, 0, 0]}
                />
                <Line
                  yAxisId="money"
                  type="monotone"
                  dataKey="feesMinor"
                  name={t("performance.fees")}
                  stroke="var(--success)"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  yAxisId="count"
                  type="monotone"
                  dataKey="fraud"
                  name={t("performance.fraud")}
                  stroke="var(--destructive)"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
