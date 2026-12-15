"use client";

import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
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
        <div className="flex flex-col gap-2" aria-busy="true">
          <span role="status" className="sr-only">
            {translate("common.loading")}
          </span>
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="flex flex-col gap-1 border-b border-border py-2">
              <div className="flex items-center gap-2">
                <Skeleton className="h-5 w-24 rounded-full" />
                <Skeleton className="h-3 w-40" />
                <Skeleton className="ms-auto h-3 w-20" />
              </div>
              <Skeleton className="h-3 w-52" />
            </div>
          ))}
        </div>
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
