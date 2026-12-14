"use client";

import { Badge } from "@/components/ui/badge";
import { dispositionMessageKey, formatEventTime, queueActionMessageKey } from "../model";
import type { RiskTranslate } from "../translations";
import type { AnalystDecision } from "../types";

export interface ReviewDecisionLogProps {
  translate: RiskTranslate;
  locale: string;
  decisions: readonly AnalystDecision[];
  decisionsLoading: boolean;
}

/** Append-only history for one queue item, including the hash chain. */
export function ReviewDecisionLog({
  translate,
  locale,
  decisions,
  decisionsLoading,
}: ReviewDecisionLogProps): React.JSX.Element {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium text-muted-foreground">
        {translate("queue.decisionLogTitle")}
      </span>
      {decisionsLoading ? (
        <p className="text-sm text-muted-foreground">{translate("common.loading")}</p>
      ) : decisions.length === 0 ? (
        <p className="text-sm text-muted-foreground">{translate("queue.decisionLogEmpty")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border text-sm">
          {decisions.map((entry) => (
            <li key={entry.id} className="flex flex-col gap-1 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{translate(queueActionMessageKey(entry.action))}</Badge>
                <span className="text-muted-foreground">
                  {translate("queue.actor")}: {entry.actorType} · {entry.actorId}
                </span>
                <span className="ms-auto text-xs text-muted-foreground">
                  {formatEventTime(entry.occurredAt, locale)}
                </span>
              </div>
              {entry.dispositionAfter ? (
                <span className="text-xs text-muted-foreground">
                  {translate(dispositionMessageKey(entry.dispositionAfter))}
                  {entry.reasonCodes?.length ? ` · ${entry.reasonCodes.join(", ")}` : ""}
                </span>
              ) : null}
              {entry.entryHash ? (
                <code dir="ltr" className="truncate text-xs text-muted-foreground">
                  {entry.entryHash}
                </code>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
