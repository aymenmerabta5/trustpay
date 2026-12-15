"use client";

import type * as React from "react";
import { formatRatePercent } from "../model";
import { MetricTile } from "./metric-tile";
import type { RiskTranslate } from "../translations";
import type { FraudMetrics } from "../types";

/** Human analyst dispositions only; simulated labels are shown separately. */
export function FraudMetricsHuman({
  translate,
  human,
  simulated,
  falseAlarms,
}: {
  translate: RiskTranslate;
  human: FraudMetrics["human"];
  simulated: FraudMetrics["simulated"];
  falseAlarms: number;
}): React.JSX.Element {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{translate("metrics.humanOnly")}</h3>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <MetricTile label={translate("metrics.confirmedFraud")} value={human.confirmedFraud} />
        <MetricTile label={translate("metrics.legitimate")} value={human.legitimate} />
        <MetricTile label={translate("metrics.falseAlarms")} value={falseAlarms} />
        <MetricTile
          label={translate("metrics.precision")}
          value={formatRatePercent(human.precisionAtReview)}
        />
        <MetricTile
          label={translate("metrics.confirmationRate")}
          value={formatRatePercent(human.confirmationRate)}
        />
        <MetricTile
          label={translate("metrics.falsePositiveRate")}
          value={formatRatePercent(human.falsePositiveRate)}
        />
      </dl>
      <p className="text-xs text-muted-foreground">
        {translate("metrics.simulatedOnly")}: {simulated.confirmedFraud} / {simulated.legitimate} /{" "}
        {simulated.escalated}
      </p>
    </section>
  );
}
