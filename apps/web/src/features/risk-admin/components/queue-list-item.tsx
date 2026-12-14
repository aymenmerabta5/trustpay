"use client";

import { Badge } from "@/components/ui/badge";
import {
  costActionMessageKey,
  dispositionMessageKey,
  formatEventTime,
  formatRiskAmount,
  queueDecisionMessageKey,
  queueStatusMessageKey,
} from "../model";
import type { RiskTranslate } from "../translations";
import type { AnalystQueueItem } from "../types";

function decisionVariant(decision: string): "destructive" | "secondary" | "default" {
  if (decision === "block") return "destructive";
  if (decision === "review") return "secondary";
  return "default";
}

function dispositionVariant(
  disposition: string | null,
): "destructive" | "secondary" | "outline" | "default" {
  if (disposition === "confirmed_fraud") return "destructive";
  if (disposition === "legitimate") return "secondary";
  if (disposition === "escalated") return "outline";
  return "default";
}

export interface QueueListItemProps {
  item: AnalystQueueItem;
  selectedId: string | null;
  translate: RiskTranslate;
  locale: string;
  onSelect(item: AnalystQueueItem): void;
}

/** One selectable queue entry: decision, status, score and disposition. */
export function QueueListItem({
  item,
  selectedId,
  translate,
  locale,
  onSelect,
}: QueueListItemProps): React.JSX.Element {
  const isSelected = item.id === selectedId;
  return (
    <li>
      <button
        type="button"
        aria-pressed={isSelected}
        onClick={() => onSelect(item)}
        className="flex w-full flex-wrap items-center gap-2 px-2 py-3 text-start transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:bg-muted"
      >
        <Badge variant={decisionVariant(item.decision)}>
          {translate(queueDecisionMessageKey(item.decision))}
        </Badge>
        {item.recommendedAction ? (
          <Badge variant={item.recommendedAction === "block" ? "destructive" : "outline"}>
            {translate(costActionMessageKey(item.recommendedAction))}
          </Badge>
        ) : null}
        <Badge variant="outline">{translate(queueStatusMessageKey(item.status))}</Badge>
        {item.score !== null ? (
          <span className="text-sm font-medium tabular-nums">
            {translate("queue.score")}: {item.score.toFixed(4)}
          </span>
        ) : null}
        {item.disposition ? (
          <Badge variant={dispositionVariant(item.disposition)}>
            {translate(dispositionMessageKey(item.disposition))}
            {item.dispositionSource === "simulated" ? " · SIM" : ""}
          </Badge>
        ) : null}
        <span className="max-w-48 truncate text-sm text-muted-foreground">{item.txnId}</span>
        {item.expectedLossMinor !== null ? (
          <span className="text-xs tabular-nums text-muted-foreground">
            {translate("cost.expectedLoss")}:{" "}
            {formatRiskAmount({ amountMinor: item.expectedLossMinor, currency: "DZD" }, locale)}
          </span>
        ) : null}
        <span className="ms-auto text-xs text-muted-foreground">
          {formatEventTime(item.flaggedAt, locale)}
        </span>
      </button>
    </li>
  );
}
