"use client";

import type * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Scale } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AdminOverview } from "../queries";
import { percent } from "../model";

const SEGMENTS = [
  { key: "open", dataKey: "open", color: "var(--warning)" },
  { key: "under_review", dataKey: "underReview", color: "var(--chart-2)" },
  { key: "resolved", dataKey: "resolved", color: "var(--success)" },
  { key: "withdrawn", dataKey: "withdrawn", color: "var(--muted-foreground)" },
] as const;

export function DisputePipeline({ data }: { data: AdminOverview }): React.JSX.Element {
  const t = useTranslations("adminInsights");
  const locale = useLocale();
  const total = data.disputes.total;
  const segments = SEGMENTS.map((segment) => ({
    ...segment,
    label: t(`disputes.${segment.key}`),
    value: data.disputes[segment.dataKey],
  }));

  return (
    <Card className="min-w-0">
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <CardTitle as="h2">{t("disputes.title")}</CardTitle>
          <CardDescription>{t("disputes.description")}</CardDescription>
        </div>
        <Link
          href="/admin/disputes"
          className="shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("disputes.openAction")}
        </Link>
      </CardHeader>
      <CardContent>
        {total === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Scale className="size-4" aria-hidden />
            </span>
            <p className="text-sm text-muted-foreground">{t("disputes.total")}: 0</p>
          </div>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-2xl font-semibold tabular-nums">
                {new Intl.NumberFormat(locale).format(total)}
              </span>
              <span className="text-xs text-muted-foreground">{t("disputes.total")}</span>
            </div>
            <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              {segments.map((segment) =>
                segment.value > 0 ? (
                  <span
                    key={segment.key}
                    className="h-full"
                    style={{
                      width: `${(segment.value / total) * 100}%`,
                      backgroundColor: segment.color,
                    }}
                  />
                ) : null,
              )}
            </div>
            <ul className="mt-4 grid grid-cols-2 gap-2 text-sm">
              {segments.map((segment) => (
                <li key={segment.key} className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span
                      aria-hidden
                      className="size-2 rounded-full"
                      style={{ backgroundColor: segment.color }}
                    />
                    {segment.label}
                  </span>
                  <span className="font-medium tabular-nums">
                    {segment.value}
                    <span className="ms-1 text-xs font-normal text-muted-foreground">
                      {percent(segment.value, total)}%
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}
