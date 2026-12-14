"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { formatLabDate, type LabRunEvent } from "../model";

export function RiskFeed({ events }: { events: readonly LabRunEvent[] }): React.JSX.Element {
  const t = useTranslations("lab");
  const locale = useLocale();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("riskFeedTitle")}</CardTitle>
        <CardDescription>{t("riskFeedDescription")}</CardDescription>
      </CardHeader>
      <CardContent>
        {events.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("noRiskEventsTitle")}</EmptyTitle>
              <EmptyDescription>{t("noRiskEventsDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {events.map((event) => (
              <li
                key={event.id}
                className="flex flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2"
              >
                <Badge variant="outline" className="font-mono" dir="ltr">
                  {String(event.meta["ruleCode"] ?? "")}
                </Badge>
                <span className="min-w-0 flex-1">{event.message}</span>
                <time className="text-xs text-muted-foreground" dateTime={event.createdAt}>
                  {formatLabDate(event.createdAt, locale)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
