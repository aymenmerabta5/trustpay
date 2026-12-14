"use client";

import type * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ScrollText, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AdminOverview } from "../queries";
import { formatOverviewTime, formatWalletAmount, prettyAction, shortId } from "../model";

function decisionVariant(decision: string): "default" | "secondary" | "destructive" | "outline" {
  if (decision === "allow") return "secondary";
  if (decision === "block") return "destructive";
  return "outline";
}

export function OperationsFeed({ data }: { data: AdminOverview }): React.JSX.Element {
  const t = useTranslations("adminInsights");
  const locale = useLocale();

  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-2">
      <Card className="min-w-0">
        <CardHeader className="flex-row items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <CardTitle as="h2">{t("feed.riskTitle")}</CardTitle>
            <CardDescription>{t("feed.riskDescription")}</CardDescription>
          </div>
          <Link
            href="/admin/fraud"
            className="shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("feed.viewFraud")}
          </Link>
        </CardHeader>
        <CardContent>
          {data.recentRiskEvents.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("feed.empty")}</p>
          ) : (
            <ul className="divide-y divide-border">
              {data.recentRiskEvents.map((event) => (
                <li key={event.id} className="flex items-start gap-3 py-3">
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
                    <ShieldAlert className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={decisionVariant(event.decision)}>
                        {t(`decisions.${event.decision}`)}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {t("feed.score", { score: event.score })}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm font-medium">
                      {event.userLabel ?? t("feed.guest")}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {event.reason ??
                        `${event.subjectType} · ${shortId(event.subjectId ?? event.id)}`}
                    </p>
                  </div>
                  <time
                    dateTime={event.createdAt}
                    className="shrink-0 text-xs text-muted-foreground"
                  >
                    {formatOverviewTime(event.createdAt, locale)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle as="h2">{t("feed.auditTitle")}</CardTitle>
          <CardDescription>{t("feed.auditDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          {data.recentAudit.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("feed.empty")}</p>
          ) : (
            <ul className="divide-y divide-border">
              {data.recentAudit.map((entry) => (
                <li key={entry.id} className="flex items-start gap-3 py-3">
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <ScrollText className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{prettyAction(entry.action)}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {entry.entityType} · {shortId(entry.entityId ?? entry.id)}
                      {entry.actorLabel ? ` · ${t("feed.by", { name: entry.actorLabel })}` : ""}
                    </p>
                  </div>
                  <div className="shrink-0 text-end">
                    {entry.currency && entry.amountMinor !== null ? (
                      <bdi className="block text-sm font-medium tabular-nums">
                        {formatWalletAmount(entry.amountMinor, entry.currency, locale)}
                      </bdi>
                    ) : null}
                    <time dateTime={entry.createdAt} className="text-xs text-muted-foreground">
                      {formatOverviewTime(entry.createdAt, locale)}
                    </time>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
