"use client";

import type * as React from "react";
import { formatMinorAmount, runStatusLabelKey, triggerLabelKey } from "../model";
import type { RiskControlTranslate } from "../translations";
import type { RiskAgentRun } from "../types";
import { formatDuration } from "./formatting";

/** Budget/usage evidence for one run (plan §4.6 item 3). */
export function RunDetailEvidence({
  run,
  translate,
  locale,
}: {
  run: RiskAgentRun;
  translate: RiskControlTranslate;
  locale: string;
}): React.JSX.Element {
  const t = translate;
  const tiles = [
    {
      label: t("runs.steps"),
      value: `${run.usage.steps} / ${run.budget.maxSteps}`,
    },
    {
      label: t("runs.tokens"),
      value: `${run.usage.tokens} / ${run.budget.maxTokens}`,
    },
    {
      label: t("runs.cost"),
      value: `${formatMinorAmount(run.usage.costMinor, locale)} / ${formatMinorAmount(run.budget.maxCostMinor, locale)}`,
    },
    {
      label: t("runs.budget"),
      value: `${run.budget.maxToolCalls} · ${formatDuration(run.budget.maxWallClockMs)}`,
    },
    { label: t("runs.triggerLabel"), value: t(triggerLabelKey(run.trigger)) },
    { label: t("runs.status"), value: t(runStatusLabelKey(run.status)) },
  ];
  return (
    <section aria-labelledby="run-evidence" className="flex flex-col gap-3">
      <h2 id="run-evidence" className="text-base font-semibold">
        {t("runs.usage")}
      </h2>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        {tiles.map((tile) => (
          <div key={tile.label} className="flex flex-col gap-1 rounded-md border border-border p-2">
            <dt className="text-xs text-muted-foreground">{tile.label}</dt>
            <dd className="tabular-nums">{tile.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
