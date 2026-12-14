"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import type { TooltipContentProps } from "recharts";

function formatDay(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00.000Z`));
}

export function FraudTrendTooltip({
  active,
  payload,
  label,
}: TooltipContentProps): React.JSX.Element | null {
  const t = useTranslations("risk");
  const locale = useLocale();
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-popover">
      <p className="mb-1 font-medium">{formatDay(String(label), locale)}</p>
      <ul className="space-y-0.5">
        {payload.map((entry) => (
          <li
            key={String(entry.dataKey)}
            className="flex items-center justify-between gap-4 text-muted-foreground"
          >
            <span>{t(`fraud.decisions.${String(entry.dataKey)}`)}</span>
            <span className="font-medium text-foreground">{Number(entry.value ?? 0)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
