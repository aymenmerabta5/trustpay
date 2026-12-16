"use client";

import type * as React from "react";
import type { RiskControlTranslate } from "../translations";
import type { AnalystQueueItem } from "../types";
import { ToneBadge } from "./shared";

/**
 * Evidence attached to one case beyond the numeric report: the model's reason
 * codes and its human-readable explanations. Read-only.
 */
export function CaseEvidence({
  selected,
  translate,
}: {
  selected: AnalystQueueItem;
  translate: RiskControlTranslate;
}): React.JSX.Element {
  const t = translate;
  return (
    <>
      {selected.reasonCodes.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{t("cases.reasonCodes")}</h3>
          <div className="flex flex-wrap gap-1.5">
            {selected.reasonCodes.map((code) => (
              <ToneBadge key={code} tone="neutral">
                <span dir="ltr">{code}</span>
              </ToneBadge>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">{t("cases.explanations")}</h3>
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
        ) : (
          <p className="text-sm text-muted-foreground">{t("cases.noExplanations")}</p>
        )}
      </div>
    </>
  );
}
