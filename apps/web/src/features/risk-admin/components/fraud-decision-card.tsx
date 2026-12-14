"use client";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  amountBandMessageKey,
  costActionMessageKey,
  costItemMessageKey,
  formatRiskAmount,
} from "../model";
import type { RiskTranslate } from "../translations";
import type { FraudScorerViewProps } from "../use-fraud-scorer";

export interface FraudDecisionCardProps {
  translate: RiskTranslate;
  locale: string;
  result: FraudScorerViewProps["result"];
  pending: boolean;
  errorText: string | null;
}

function decisionVariant(decision: string): "destructive" | "secondary" | "default" {
  if (decision === "block") return "destructive";
  if (decision === "review") return "secondary";
  return "default";
}

function actionVariant(action: string): "destructive" | "secondary" | "outline" | "default" {
  if (action === "block") return "destructive";
  if (action === "hold" || action === "challenge") return "secondary";
  if (action === "review") return "outline";
  return "default";
}

const COST_ITEMS = ["approve", "review", "challenge", "hold", "block"] as const;

/** Explained approve / review / block result with the cost-sensitive action. */
export function FraudDecisionCard({
  translate,
  locale,
  result,
  pending,
  errorText,
}: FraudDecisionCardProps): React.JSX.Element {
  const loss = result?.expectedLoss ?? null;
  const dzd = (dzdValue: number) =>
    formatRiskAmount({ amountMinor: Math.round(dzdValue * 100), currency: "DZD" }, locale);
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{translate("scorer.resultTitle")}</CardTitle>
        {result ? (
          <CardDescription>
            {result.modelName} · {result.modelVersion}
          </CardDescription>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {errorText ? (
          <p role="alert" className="text-sm text-destructive">
            {errorText}
          </p>
        ) : null}
        {!result ? (
          <p className="text-sm text-muted-foreground">
            {pending ? translate("common.loading") : translate("scorer.empty")}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={decisionVariant(result.decision)}>
                {translate(`scorer.decision.${result.decision}`)}
              </Badge>
              <Badge variant={actionVariant(result.action)}>
                {translate(costActionMessageKey(result.action))}
              </Badge>
              <span className="text-sm font-medium tabular-nums">
                {translate("scorer.score")}: {result.score.toFixed(4)}
              </span>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">{translate("scorer.thresholds")}</dt>
              <dd className="tabular-nums">
                {result.thresholds.review.toFixed(3)} / {result.thresholds.block.toFixed(3)}
              </dd>
              {result.amountBand ? (
                <>
                  <dt className="text-muted-foreground">{translate("cost.amountBand")}</dt>
                  <dd>{translate(amountBandMessageKey(result.amountBand))}</dd>
                </>
              ) : null}
              {loss ? (
                <>
                  <dt className="text-muted-foreground">{translate("cost.expectedLoss")}</dt>
                  <dd className="tabular-nums">{dzd(loss.chosenCostDzd)}</dd>
                  <dt className="text-muted-foreground">{translate("cost.expectedFraudLoss")}</dt>
                  <dd className="tabular-nums">{dzd(loss.expectedFraudLossDzd)}</dd>
                </>
              ) : null}
            </dl>
            {loss ? (
              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  {translate("cost.title")}
                </span>
                <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
                  {COST_ITEMS.map((item) => (
                    <li
                      key={item}
                      className={
                        item === result.action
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
            ) : null}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                {translate("scorer.reasonsTitle")}
              </span>
              <ul className="flex flex-col gap-2">
                {result.reasonCodes.map((reason, index) => (
                  <li
                    key={`${reason.code}-${index}`}
                    className="rounded-md border border-border p-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{reason.code}</Badge>
                      <span className="text-sm font-medium">{reason.label}</span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{reason.detail}</p>
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-xs text-muted-foreground">{translate("scorer.candidateNote")}</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
