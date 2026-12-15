"use client";

import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { runStatusLabelKey, runStatusTone, tierLabelKey, triggerLabelKey } from "../model";
import type { RiskControlTranslate } from "../translations";
import type { RiskAgentRun } from "../types";
import { ToneBadge, formatTimestamp } from "./shared";

/** Drawer header and the "why this run" facts (plan §4.6 items 1–2). */
export function RunDetailHeader({
  run,
  translate,
  locale,
}: {
  run: RiskAgentRun;
  translate: RiskControlTranslate;
  locale: string;
}): React.JSX.Element {
  const t = translate;
  return (
    <>
      <section aria-labelledby="run-header" className="flex flex-col gap-3">
        <h2 id="run-header" className="text-base font-semibold">
          {t("runs.title")}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <ToneBadge tone={runStatusTone(run.status)}>{t(runStatusLabelKey(run.status))}</ToneBadge>
          <ToneBadge tone="muted">{t(tierLabelKey(run.tier))}</ToneBadge>
          <ToneBadge tone="info">{t(triggerLabelKey(run.trigger))}</ToneBadge>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">{t("runs.subject")}</dt>
          <dd className="min-w-0 break-all">
            {run.subjectType ?? "—"} / {run.subjectId ?? "—"}
          </dd>
          <dt className="text-muted-foreground">{t("runs.address")}</dt>
          <dd className="min-w-0 break-all font-mono text-xs" dir="ltr">
            {run.address}
          </dd>
          <dt className="text-muted-foreground">{t("runs.model")}</dt>
          <dd className="font-mono text-xs" dir="ltr">
            {run.model ?? "—"}
          </dd>
          <dt className="text-muted-foreground">{t("runs.promptVersion")}</dt>
          <dd className="font-mono text-xs" dir="ltr">
            {run.promptVersion}
          </dd>
          <dt className="text-muted-foreground">{t("runs.policyVersion")}</dt>
          <dd className="font-mono text-xs" dir="ltr">
            {run.policyVersion ?? "—"}
          </dd>
          <dt className="text-muted-foreground">{t("runs.createdAt")}</dt>
          <dd>
            <time dateTime={run.createdAt} className="tabular-nums">
              {formatTimestamp(run.createdAt, locale)}
            </time>
          </dd>
          <dt className="text-muted-foreground">{t("runs.startedAt")}</dt>
          <dd>
            {run.startedAt ? (
              <time dateTime={run.startedAt} className="tabular-nums">
                {formatTimestamp(run.startedAt, locale)}
              </time>
            ) : (
              "—"
            )}
          </dd>
        </dl>
      </section>

      <section aria-labelledby="run-why" className="flex flex-col gap-3">
        <h2 id="run-why" className="text-base font-semibold">
          {t("runs.triggerLabel")}
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">
          {t(triggerLabelKey(run.trigger))} · {t("runs.policyVersion")} · {run.policyVersion ?? "—"}
        </p>
        {run.error ? (
          <Alert variant="destructive">
            <AlertTitle>{t("runs.errorTitle")}</AlertTitle>
            <AlertDescription>{run.error}</AlertDescription>
          </Alert>
        ) : null}
      </section>
    </>
  );
}
