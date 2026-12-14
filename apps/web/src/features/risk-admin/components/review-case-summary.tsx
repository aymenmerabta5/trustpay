"use client";

import { Badge } from "@/components/ui/badge";
import {
  dispositionMessageKey,
  formatEventTime,
  queueDecisionMessageKey,
  queueStatusMessageKey,
} from "../model";
import type { RiskTranslate } from "../translations";
import type { AnalystQueueItem } from "../types";

export interface ReviewCaseSummaryProps {
  translate: RiskTranslate;
  locale: string;
  selected: AnalystQueueItem;
}

/** Snapshot of one flagged payment: decision, queue fields and explanations. */
export function ReviewCaseSummary({
  translate,
  locale,
  selected,
}: ReviewCaseSummaryProps): React.JSX.Element {
  const outcome =
    selected.dispositionSource === "simulated"
      ? translate("queue.finalLabel.simulated")
      : selected.finalLabel === 1
        ? translate("queue.finalLabel.confirmed")
        : selected.finalLabel === 0
          ? translate("queue.finalLabel.legitimate")
          : translate("queue.finalLabel.open");
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={selected.decision === "block" ? "destructive" : "secondary"}>
          {translate(queueDecisionMessageKey(selected.decision))}
        </Badge>
        <Badge variant="outline">{translate(queueStatusMessageKey(selected.status))}</Badge>
        {selected.disposition ? (
          <Badge variant="outline">
            {translate(dispositionMessageKey(selected.disposition))}
            {selected.dispositionSource === "simulated" ? " · SIM" : ""}
          </Badge>
        ) : null}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-muted-foreground">{translate("queue.score")}</dt>
        <dd className="tabular-nums">
          {selected.score !== null ? selected.score.toFixed(4) : "—"}
        </dd>
        <dt className="text-muted-foreground">{translate("queue.priority")}</dt>
        <dd className="tabular-nums">{selected.priority}</dd>
        <dt className="text-muted-foreground">{translate("queue.assignedTo")}</dt>
        <dd className="break-all">{selected.assignedAnalystId ?? translate("queue.unassigned")}</dd>
        <dt className="text-muted-foreground">{translate("queue.environment")}</dt>
        <dd>{selected.environment}</dd>
        <dt className="text-muted-foreground">{translate("queue.modelVersion")}</dt>
        <dd className="break-all">{selected.modelVersion ?? "—"}</dd>
        <dt className="text-muted-foreground">{translate("queue.slaDue")}</dt>
        <dd>{selected.slaDueAt ? formatEventTime(selected.slaDueAt, locale) : "—"}</dd>
        <dt className="text-muted-foreground">{translate("queue.outcomeLabel")}</dt>
        <dd>{outcome}</dd>
      </dl>
      {selected.explanations.length > 0 ? (
        <ul className="flex flex-col gap-1.5 text-sm">
          {selected.explanations.map((line, index) => (
            <li key={index} className="flex gap-2">
              <span aria-hidden className="text-muted-foreground">
                •
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
