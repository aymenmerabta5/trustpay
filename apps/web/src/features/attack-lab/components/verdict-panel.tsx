"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { formatLabMoney, outcomeNumber, outcomeString, verdictOf, type LabRun } from "../model";

export function VerdictPanel({ run }: { run: LabRun | null }): React.JSX.Element {
  const t = useTranslations("lab");
  const locale = useLocale();
  const verdict = verdictOf(run);
  const drainedMinor = outcomeNumber(run, "drainedMinor");
  const fundingSpentMinor = outcomeNumber(run, "fundingSpentMinor");
  const stoppedBy = outcomeString(run, "stoppedBy");
  const allowedCount = outcomeNumber(run, "allowedCount");
  const heldCount = outcomeNumber(run, "heldCount");
  const blockedCount = outcomeNumber(run, "blockedCount");
  const challengedCount = outcomeNumber(run, "challengedCount");

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{t("verdictTitle")}</CardTitle>
          {verdict ? (
            <Badge
              variant={
                verdict === "stopped"
                  ? "default"
                  : verdict === "succeeded"
                    ? "destructive"
                    : "secondary"
              }
            >
              {verdict === "stopped"
                ? t("verdictStopped")
                : verdict === "succeeded"
                  ? t("verdictSucceeded")
                  : t("verdictBaseline")}
            </Badge>
          ) : null}
        </div>
        <CardDescription>{t("verdictDescription")}</CardDescription>
      </CardHeader>
      <CardContent>
        {!run ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("noRunTitle")}</EmptyTitle>
              <EmptyDescription>{t("noRunDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">{t("drained")}</dt>
              <dd className="mt-1 text-lg font-semibold" dir="ltr">
                {formatLabMoney(drainedMinor, "DZD", locale)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t("fundingSpent")}</dt>
              <dd className="mt-1 text-lg font-semibold" dir="ltr">
                {formatLabMoney(fundingSpentMinor, "DZD", locale)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t("stoppedBy")}</dt>
              <dd className="mt-1 font-mono text-sm" dir="ltr">
                {stoppedBy ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t("stepsSummary")}</dt>
              <dd className="mt-1 text-sm">
                {t("stepsCounts", {
                  allowed: allowedCount,
                  challenged: challengedCount,
                  held: heldCount,
                  blocked: blockedCount,
                })}
              </dd>
            </div>
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
