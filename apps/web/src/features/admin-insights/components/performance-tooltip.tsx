"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import type { TooltipContentProps } from "recharts";
import { formatWalletAmount } from "../model";
import { formatChartDay } from "../model";

export function PerformanceTooltip({
  active,
  payload,
  label,
  currency,
}: TooltipContentProps & { currency: string }): React.JSX.Element | null {
  const t = useTranslations("adminInsights");
  const locale = useLocale();
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-popover">
      <p className="mb-1.5 font-medium">{formatChartDay(String(label), locale)}</p>
      <ul className="space-y-1">
        {payload.map((entry) => {
          const key = String(entry.dataKey ?? "");
          const isMoney = key === "volumeMinor" || key === "feesMinor";
          const value = Number(entry.value ?? 0);
          return (
            <li key={key} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span
                  aria-hidden
                  className="size-2 rounded-full"
                  style={{ backgroundColor: entry.color }}
                />
                {String(entry.name ?? "")}
              </span>
              <bdi className="font-medium tabular-nums">
                {isMoney
                  ? formatWalletAmount(value, currency, locale)
                  : new Intl.NumberFormat(locale).format(value)}
              </bdi>
            </li>
          );
        })}
      </ul>
      <p className="sr-only">{t("performance.axisCount")}</p>
    </div>
  );
}
