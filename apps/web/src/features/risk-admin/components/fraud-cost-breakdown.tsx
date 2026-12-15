"use client";

import { costItemMessageKey, formatRiskAmount } from "../model";
import type { RiskTranslate } from "../translations";
import type { FraudScorerViewProps } from "../use-fraud-scorer";

const COST_ITEMS = ["approve", "review", "challenge", "hold", "block"] as const;

export interface FraudCostBreakdownProps {
  loss: NonNullable<NonNullable<FraudScorerViewProps["result"]>["expectedLoss"]>;
  action: string;
  translate: RiskTranslate;
  locale: string;
}

/** Expected cost of every action, with the chosen one highlighted. */
export function FraudCostBreakdown({
  loss,
  action,
  translate,
  locale,
}: FraudCostBreakdownProps): React.JSX.Element {
  const dzd = (value: number) =>
    formatRiskAmount({ amountMinor: Math.round(value * 100), currency: "DZD" }, locale);
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium text-muted-foreground">{translate("cost.title")}</span>
      <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
        {COST_ITEMS.map((item) => (
          <li
            key={item}
            className={
              item === action
                ? "flex items-center justify-between gap-3 bg-muted/60 px-2.5 py-1.5 text-sm font-medium"
                : "flex items-center justify-between gap-3 px-2.5 py-1.5 text-sm"
            }
          >
            <span>{translate(costItemMessageKey(item))}</span>
            <span className="tabular-nums">{dzd(loss.costs[item])}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
