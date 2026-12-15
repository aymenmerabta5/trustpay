"use client";

import { reasonCodeToSafetyMessage } from "@repo/services/risk-safety";
import { Badge } from "@/components/ui/badge";
import { safetyLocaleOf } from "../model";
import type { RiskTranslate } from "../translations";
import type { FraudScorerViewProps } from "../use-fraud-scorer";

export interface CustomerSafetyListProps {
  reasonCodes: NonNullable<FraudScorerViewProps["result"]>["reasonCodes"];
  locale: string;
  translate: RiskTranslate;
  params?: Record<string, string | number>;
}

/** What the customer would read for each reason code, next to the analyst view. */
export function CustomerSafetyList({
  reasonCodes,
  locale,
  translate,
  params = {},
}: CustomerSafetyListProps): React.JSX.Element {
  const safetyLocale = safetyLocaleOf(locale);
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium text-muted-foreground">
        {translate("scorer.customerMessage")}
      </span>
      <ul className="flex flex-col gap-2">
        {reasonCodes.map((reason, index) => {
          const message = reasonCodeToSafetyMessage(reason.code, safetyLocale, params);
          return (
            <li
              key={`safety-${reason.code}-${index}`}
              className="rounded-md border border-border p-2.5"
            >
              <Badge variant={message.severity === "danger" ? "destructive" : "secondary"}>
                {message.title}
              </Badge>
              <p className="mt-1 text-sm text-muted-foreground">{message.body}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
