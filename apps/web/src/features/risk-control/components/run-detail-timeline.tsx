"use client";

import type * as React from "react";
import { formatMinorAmount } from "../model";
import type { RiskControlTranslate } from "../translations";
import type { RiskAgentStep } from "../types";
import { ToneBadge, formatDuration, formatTimestamp } from "./shared";

/** Agent timeline: model turns, tool calls and their measured cost (plan §4.6.4). */
export function RunDetailTimeline({
  steps,
  translate,
  locale,
}: {
  steps: readonly RiskAgentStep[];
  translate: RiskControlTranslate;
  locale: string;
}): React.JSX.Element {
  const t = translate;
  return (
    <section aria-labelledby="run-timeline" className="flex flex-col gap-3">
      <h2 id="run-timeline" className="text-base font-semibold">
        {t("runs.stepsTitle")}
      </h2>
      {steps.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("runs.noSteps")}</p>
      ) : (
        <ol className="flex flex-col gap-2 border-s border-border ps-4">
          {steps.map((step) => (
            <li key={step.id} className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <ToneBadge
                  tone={
                    step.status === "ok" ? "success" : step.status === "error" ? "danger" : "muted"
                  }
                >
                  {step.kind} · {step.status}
                </ToneBadge>
                <span className="text-sm font-medium">{step.name}</span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {formatDuration(step.durationMs)}
                </span>
              </div>
              <span className="text-xs text-muted-foreground">
                {t("runs.tokens")}: {step.tokenIn + step.tokenOut} · {t("runs.cost")}:{" "}
                {formatMinorAmount(step.costMinor, locale)} ·{" "}
                {formatTimestamp(step.createdAt, locale)}
              </span>
              {step.error ? <span className="text-xs text-destructive">{step.error}</span> : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
