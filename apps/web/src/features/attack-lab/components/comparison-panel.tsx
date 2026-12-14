"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { verdictOf, type LabRun } from "../model";

function verdictLabelKey(
  run: LabRun | null,
): "verdictStopped" | "verdictSucceeded" | "verdictBaseline" | null {
  const verdict = verdictOf(run);
  if (verdict === "stopped") return "verdictStopped";
  if (verdict === "succeeded") return "verdictSucceeded";
  if (verdict === "baseline_passed") return "verdictBaseline";
  return null;
}

export function ComparisonPanel({
  offRun,
  onRun,
}: {
  offRun: LabRun | null;
  onRun: LabRun | null;
}): React.JSX.Element {
  const t = useTranslations("lab");
  const offKey = verdictLabelKey(offRun);
  const onKey = verdictLabelKey(onRun);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("comparisonTitle")}</CardTitle>
        <CardDescription>{t("comparisonDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-md border border-border px-3 py-2 text-sm">
          <span className="font-medium">{t("compareOff")}: </span>
          {offKey ? <span>{t(offKey)}</span> : <span className="text-muted-foreground">—</span>}
        </div>
        <div className="rounded-md border border-border px-3 py-2 text-sm">
          <span className="font-medium">{t("compareOn")}: </span>
          {onKey ? <span>{t(onKey)}</span> : <span className="text-muted-foreground">—</span>}
        </div>
      </CardContent>
    </Card>
  );
}
