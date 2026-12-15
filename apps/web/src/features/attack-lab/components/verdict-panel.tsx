"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import {
  formatLabMoney,
  isKnownDefenseLayer,
  outcomeNumber,
  outcomeString,
  runLayerIds,
  runStoppedByLayer,
  verdictOf,
  type LabRun,
} from "../model";

export function VerdictPanel({ run }: { run: LabRun | null }): React.JSX.Element {
  const t = useTranslations("lab");
  const locale = useLocale();
  const verdict = verdictOf(run);
  const drainedMinor = outcomeNumber(run, "drainedMinor");
  const fundingSpentMinor = outcomeNumber(run, "fundingSpentMinor");
  const stoppedBy = outcomeString(run, "stoppedBy");
  const stoppedByLayer = runStoppedByLayer(run);
  const layerIds = runLayerIds(run);
  const allowedCount = outcomeNumber(run, "allowedCount");
  const heldCount = outcomeNumber(run, "heldCount");
  const blockedCount = outcomeNumber(run, "blockedCount");
  const challengedCount = outcomeNumber(run, "challengedCount");

  function layerLabel(id: string): string {
    return isKnownDefenseLayer(id) ? t(`layers.${id}` as never) : id;
  }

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
        {run ? (
          <div className="mt-5 flex flex-col gap-2 border-t border-border pt-4">
            <span className="text-xs text-muted-foreground">{t("caughtByLayers")}</span>
            <div className="flex flex-wrap gap-2">
              {layerIds.length === 0 ? (
                <span className="text-sm text-muted-foreground">—</span>
              ) : (
                layerIds.map((id) => (
                  <Badge key={id} variant={id === stoppedByLayer ? "default" : "secondary"}>
                    {layerLabel(id)}
                  </Badge>
                ))
              )}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
