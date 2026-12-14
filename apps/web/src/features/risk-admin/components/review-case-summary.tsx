"use client";

import { Badge } from "@/components/ui/badge";
import {
  amountBandMessageKey,
  costActionMessageKey,
  dispositionMessageKey,
  formatEventTime,
  formatRiskAmount,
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
  const amount =
    selected.amountMinor !== null && selected.currency
      ? formatRiskAmount({ amountMinor: selected.amountMinor, currency: selected.currency }, locale)
      : null;
  const thresholds =
    selected.thresholdReview !== null && selected.thresholdBlock !== null
      ? `${selected.thresholdReview.toFixed(3)} / ${selected.thresholdBlock.toFixed(3)}`
      : null;
  const evidence = (value: string | null) => (
    <code dir="ltr" className="break-all text-xs">
      {value ?? "—"}
    </code>
  );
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
        <dt className="text-muted-foreground">{translate("queue.amount")}</dt>
        <dd className="tabular-nums">{amount ?? "—"}</dd>
        <dt className="text-muted-foreground">{translate("queue.thresholds")}</dt>
        <dd className="tabular-nums">{thresholds ?? "—"}</dd>
        <dt className="text-muted-foreground">{translate("cost.action")}</dt>
        <dd>
          {selected.recommendedAction
            ? translate(costActionMessageKey(selected.recommendedAction))
            : "—"}
        </dd>
        <dt className="text-muted-foreground">{translate("cost.amountBand")}</dt>
        <dd>{selected.amountBand ? translate(amountBandMessageKey(selected.amountBand)) : "—"}</dd>
        <dt className="text-muted-foreground">{translate("cost.expectedLoss")}</dt>
        <dd className="tabular-nums">
          {selected.expectedLossMinor !== null
            ? formatRiskAmount({ amountMinor: selected.expectedLossMinor, currency: "DZD" }, locale)
            : "—"}
        </dd>
        <dt className="text-muted-foreground">{translate("queue.payer")}</dt>
        <dd>{evidence(selected.payerUserId)}</dd>
        <dt className="text-muted-foreground">{translate("queue.merchant")}</dt>
        <dd>{evidence(selected.merchantId)}</dd>
        <dt className="text-muted-foreground">{translate("queue.device")}</dt>
        <dd>{evidence(selected.deviceId)}</dd>
        <dt className="text-muted-foreground">{translate("queue.ipAddress")}</dt>
        <dd>{evidence(selected.ipAddress)}</dd>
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
