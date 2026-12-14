"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { AdminOverview } from "../queries";
import { percent } from "../model";

const SLICES = [
  { key: "allow", color: "var(--success)" },
  { key: "challenge", color: "var(--chart-2)" },
  { key: "hold", color: "var(--warning)" },
  { key: "block", color: "var(--destructive)" },
] as const;

export function FraudMix({ data }: { data: AdminOverview }): React.JSX.Element {
  const t = useTranslations("adminInsights");
  const locale = useLocale();
  const total = data.risk.total;
  const slices = SLICES.map((slice) => ({
    ...slice,
    label: t(`riskMix.${slice.key}`),
    value: data.risk[slice.key],
  })).filter((slice) => slice.value > 0);

  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <CardTitle as="h2">{t("riskMix.title")}</CardTitle>
            <CardDescription>{t("riskMix.description")}</CardDescription>
          </div>
          {data.risk.pendingReview > 0 ? (
            <Badge variant="destructive" className="shrink-0">
              {t("riskMix.pending", { count: data.risk.pendingReview })}
            </Badge>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        {total === 0 ? (
          <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-border text-center text-sm text-muted-foreground">
            {t("riskMix.empty")}
          </div>
        ) : (
          <>
            <div className="relative h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={slices}
                    dataKey="value"
                    nameKey="label"
                    innerRadius={56}
                    outerRadius={78}
                    paddingAngle={2}
                    strokeWidth={0}
                    isAnimationActive={false}
                  >
                    {slices.map((slice) => (
                      <Cell key={slice.key} fill={slice.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const slice = payload[0]?.payload as
                        | { label: string; value: number }
                        | undefined;
                      if (!slice) return null;
                      return (
                        <div className="rounded-lg border border-border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-popover">
                          <p className="font-medium">{slice.label}</p>
                          <p className="text-muted-foreground">
                            {new Intl.NumberFormat(locale).format(slice.value)}
                          </p>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-semibold tabular-nums">
                  {new Intl.NumberFormat(locale).format(total)}
                </span>
                <span className="text-xs text-muted-foreground">{t("riskMix.total")}</span>
              </div>
            </div>
            <ul className="mt-4 grid grid-cols-2 gap-2 text-sm">
              {slices.map((slice) => (
                <li key={slice.key} className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span
                      aria-hidden
                      className="size-2 rounded-full"
                      style={{ backgroundColor: slice.color }}
                    />
                    {slice.label}
                  </span>
                  <span className="font-medium tabular-nums">{percent(slice.value, total)}%</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}
