"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCompactWalletAmount } from "@/features/wallet/model";
import type { WalletActivity } from "@/features/wallet/queries";
import { formatShortDay, type DashboardRange } from "../model";
import { ActivityControls } from "./activity-controls";
import { ActivitySummary } from "./activity-summary";
import { ActivityTooltip } from "./activity-tooltip";

export function ActivityPanel({
  activity,
  currency,
  pending,
  range,
  onRangeChange,
  currencies,
  onCurrencyChange,
}: {
  activity: WalletActivity | undefined;
  currency: string;
  pending: boolean;
  range: DashboardRange;
  onRangeChange: (range: DashboardRange) => void;
  currencies: readonly string[];
  onCurrencyChange: (currency: string) => void;
}): React.JSX.Element {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const gradientId = "dashboard-inflow";

  return (
    <Card className="min-w-0">
      <CardHeader className="gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <CardTitle as="h2">{t("home.activity.title")}</CardTitle>
            <CardDescription>{t("home.activity.description")}</CardDescription>
          </div>
          <ActivityControls
            range={range}
            onRangeChange={onRangeChange}
            currencies={currencies}
            currency={currency}
            onCurrencyChange={onCurrencyChange}
          />
        </div>
        {activity ? <ActivitySummary activity={activity} currency={currency} /> : null}
      </CardHeader>
      <CardContent>
        {pending ? (
          <Skeleton className="h-64 w-full" aria-busy="true" />
        ) : !activity ? (
          <p className="py-12 text-center text-sm text-muted-foreground">
            {t("home.activity.unavailable")}
          </p>
        ) : activity.entryCount === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border text-center">
            <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Activity className="size-5" aria-hidden />
            </span>
            <p className="text-sm text-muted-foreground">{t("home.activity.empty")}</p>
          </div>
        ) : (
          <div className="h-64 w-full" aria-label={t("home.activity.title")} role="img">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activity.buckets} margin={{ top: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  minTickGap={28}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                  tickFormatter={(value: string) => formatShortDay(value, locale)}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={68}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                  tickFormatter={(value: number) =>
                    formatCompactWalletAmount(value, currency, locale)
                  }
                />
                <Tooltip
                  cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
                  content={(props) => <ActivityTooltip {...props} currency={currency} />}
                />
                <Area
                  type="monotone"
                  dataKey="inflowMinor"
                  name={t("home.activity.inflow")}
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  fill={`url(#${gradientId})`}
                />
                <Area
                  type="monotone"
                  dataKey="outflowMinor"
                  name={t("home.activity.outflow")}
                  stroke="var(--chart-3)"
                  strokeWidth={2}
                  fill="transparent"
                  strokeDasharray="5 4"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
