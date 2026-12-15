"use client";

import type * as React from "react";
import { formatHours } from "../model";
import { MetricTile } from "./metric-tile";
import type { RiskTranslate } from "../translations";
import type { FraudMetrics } from "../types";

/** Analyst queue load and decision latency. */
export function FraudMetricsQueue({
  translate,
  queue,
  pendingReview,
}: {
  translate: RiskTranslate;
  queue: FraudMetrics["queue"];
  pendingReview: number;
}): React.JSX.Element {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{translate("queue.title")}</h3>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MetricTile label={translate("metrics.openQueue")} value={queue.open} />
        <MetricTile label={translate("metrics.pendingReview")} value={pendingReview} />
        <MetricTile label={translate("metrics.decided")} value={queue.decided} />
        <MetricTile label={translate("metrics.escalated")} value={queue.escalated} />
        <MetricTile
          label={translate("metrics.oldestOpen")}
          value={queue.oldestOpenAgeHours ?? "—"}
          hint={translate("metrics.hoursHint")}
        />
        <MetricTile
          label={translate("metrics.avgDecisionHours")}
          value={formatHours(queue.avgDecisionHours)}
          hint={translate("metrics.hoursHint")}
        />
        <MetricTile
          label={translate("metrics.avgFraudConfirmationHours")}
          value={formatHours(queue.avgFraudConfirmationHours)}
          hint={translate("metrics.hoursHint")}
        />
      </dl>
    </section>
  );
}
