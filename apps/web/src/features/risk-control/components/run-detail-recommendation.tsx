"use client";

import type * as React from "react";
import type { RiskControlTranslate } from "../translations";
import type { RiskAgentRun } from "../types";
import { JsonBlock } from "./shared";

/** The run's own recommendation/outcome, shown verbatim or as an honest empty. */
export function RunDetailRecommendation({
  run,
  translate,
}: {
  run: RiskAgentRun;
  translate: RiskControlTranslate;
}): React.JSX.Element {
  return (
    <section aria-labelledby="run-recommendation" className="flex flex-col gap-3">
      <h2 id="run-recommendation" className="text-base font-semibold">
        {translate("nextActions.title")}
      </h2>
      <JsonBlock
        label={translate("runs.detailTitle")}
        value={run.outcome}
        emptyLabel={translate("nextActions.empty")}
      />
    </section>
  );
}
