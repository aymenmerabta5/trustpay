"use client";

import type * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AdminOverview } from "../queries";

export function TopRules({ data }: { data: AdminOverview }): React.JSX.Element {
  const t = useTranslations("adminInsights");
  const max = Math.max(1, ...data.topRules.map((rule) => rule.count));

  return (
    <Card className="min-w-0">
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <CardTitle as="h2">{t("rules.title")}</CardTitle>
          <CardDescription>{t("rules.description")}</CardDescription>
        </div>
        <Link
          href="/admin/risk-rules"
          className="shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("rules.manage")}
        </Link>
      </CardHeader>
      <CardContent>
        {data.topRules.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{t("rules.empty")}</p>
        ) : (
          <ul className="space-y-4">
            {data.topRules.map((rule) => (
              <li key={rule.ruleCode}>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <code dir="ltr" className="truncate font-mono text-xs font-medium">
                    {rule.ruleCode}
                  </code>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {t("rules.hits", { count: rule.count })}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-brand"
                    style={{ width: `${Math.round((rule.count / max) * 100)}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {t("rules.hold", { count: rule.hold })} ·{" "}
                  {t("rules.block", { count: rule.block })}
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
