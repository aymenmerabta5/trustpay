"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinor } from "../models";
import type { RecurringWorkspaceModel } from "../use-recurring";

export function RecurringList({ ws }: { ws: RecurringWorkspaceModel }): React.JSX.Element {
  const t = useTranslations("lifecycle");
  const locale = useLocale();
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  if (ws.list.loading && ws.list.items.length === 0) {
    return (
      <Card>
        <CardContent className="pt-6" aria-busy="true">
          <Skeleton className="h-24 w-full" />
        </CardContent>
      </Card>
    );
  }
  if (ws.list.error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{t("recurring.title")}</AlertTitle>
        <AlertDescription>{ws.list.error}</AlertDescription>
      </Alert>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("recurring.title")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {ws.list.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("recurring.empty")}</p>
        ) : (
          ws.list.items.map((item) => (
            <article key={item.id} className="flex flex-col gap-3 rounded-lg border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium" dir="ltr">
                  {formatMinor(item.amountMinor, item.currency, locale)}
                </span>
                <span className="text-sm text-muted-foreground">
                  {t(`recurring.intervals.${item.interval}` as never)}
                </span>
                <Badge variant="secondary">{t(`status.${item.status}` as never)}</Badge>
              </div>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">{t("recurring.nextRun")}</dt>
                  <dd>{item.nextRunAt ? dateFormat.format(new Date(item.nextRunAt)) : "—"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{t("recurring.lastRun")}</dt>
                  <dd>{item.lastRunAt ? dateFormat.format(new Date(item.lastRunAt)) : "—"}</dd>
                </div>
              </dl>
              {item.runs && item.runs.length > 0 ? (
                <div>
                  <h3 className="pb-1 text-sm font-medium">{t("recurring.history")}</h3>
                  <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
                    {item.runs.slice(-5).map((run, index) => (
                      <li key={`${run.scheduledFor}-${index}`}>
                        <span dir="ltr">{dateFormat.format(new Date(run.scheduledFor))}</span>
                        {" · "}
                        {t(`status.${run.status}` as never)}
                        {run.reason ? ` · ${t("recurring.runReason")}: ${run.reason}` : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {item.status === "active" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={ws.flow.pending}
                    onClick={() => ws.list.pause(item.id)}
                  >
                    {t("recurring.pause")}
                  </Button>
                ) : null}
                {item.status === "paused" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={ws.flow.pending}
                    onClick={() => ws.list.resume(item.id)}
                  >
                    {t("recurring.resume")}
                  </Button>
                ) : null}
                {item.status === "active" || item.status === "paused" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={ws.flow.pending}
                    onClick={() => ws.list.cancel(item.id)}
                  >
                    {t("recurring.cancel")}
                  </Button>
                ) : null}
              </div>
            </article>
          ))
        )}
      </CardContent>
    </Card>
  );
}
