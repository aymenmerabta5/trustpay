"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { formatLabDate, verdictOf, type LabRun } from "../model";

export function RecentRuns({
  runs,
  activeRunId,
  onOpenRun,
}: {
  runs: readonly LabRun[];
  activeRunId: string | null;
  onOpenRun: (runId: string) => void;
}): React.JSX.Element {
  const t = useTranslations("lab");
  const locale = useLocale();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("recentRunsTitle")}</CardTitle>
        <CardDescription>{t("recentRunsDescription")}</CardDescription>
      </CardHeader>
      <CardContent>
        {runs.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("noRunsTitle")}</EmptyTitle>
              <EmptyDescription>{t("noRunsDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {runs.map((run) => {
              const verdict = verdictOf(run);
              return (
                <li key={run.id}>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto w-full justify-start gap-2 px-3 py-2 text-start"
                    aria-pressed={activeRunId === run.id}
                    onClick={() => onOpenRun(run.id)}
                  >
                    <span className="font-medium">
                      {t(`scenarios.${run.scenario}.title` as never)}
                    </span>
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
                          : verdict === "baseline_passed"
                            ? t("verdictBaseline")
                            : run.status}
                    </Badge>
                    <time className="text-xs text-muted-foreground" dateTime={run.createdAt}>
                      {formatLabDate(run.createdAt, locale)}
                    </time>
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
