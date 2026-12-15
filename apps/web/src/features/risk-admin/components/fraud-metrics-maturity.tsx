"use client";

import type * as React from "react";
import { formatRatePercent } from "../model";
import { MetricTile } from "./metric-tile";
import type { RiskTranslate } from "../translations";
import type { FraudMetrics } from "../types";

/** Share of the window's human labels that passed the maturity delay. */
export function FraudMetricsMaturity({
  translate,
  labelMaturity,
}: {
  translate: RiskTranslate;
  labelMaturity: FraudMetrics["labelMaturity"];
}): React.JSX.Element {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{translate("metrics.maturityTitle")}</h3>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <MetricTile label={translate("metrics.mature")} value={labelMaturity.mature} />
        <MetricTile label={translate("metrics.immature")} value={labelMaturity.immature} />
        <MetricTile
          label={translate("metrics.maturityRate")}
          value={formatRatePercent(labelMaturity.maturityRate)}
        />
      </dl>
      <p className="text-xs text-muted-foreground">
        {translate("metrics.maturityHint", { days: labelMaturity.maturityDays })}
      </p>
    </section>
  );
}
