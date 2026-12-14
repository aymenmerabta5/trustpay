"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FraudDecisionCard } from "./fraud-decision-card";
import { ScorerForm } from "./scorer-form";
import type { FraudScorerViewProps, ScorerPreset } from "../use-fraud-scorer";

const PRESETS: readonly ScorerPreset[] = ["ordinary", "hardCase", "simSwap", "newMerchantBurst"];

/** QR payment scoring workspace: presets, payment fields, explained decision. */
export function PaymentScorer({
  translate,
  locale,
  form,
  result,
  pending,
  errorText,
  applyPreset,
}: FraudScorerViewProps): React.JSX.Element {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
      <Card>
        <CardHeader>
          <CardTitle as="h2">{translate("scorer.title")}</CardTitle>
          <CardDescription>{translate("scorer.description")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              {translate("scorer.presetTitle")}
            </span>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => applyPreset(preset)}
                >
                  {translate(`scorer.preset.${preset}`)}
                </Button>
              ))}
            </div>
          </div>
          <ScorerForm translate={translate} form={form} />
        </CardContent>
      </Card>
      <FraudDecisionCard
        translate={translate}
        locale={locale}
        result={result}
        pending={pending}
        errorText={errorText}
      />
    </div>
  );
}
