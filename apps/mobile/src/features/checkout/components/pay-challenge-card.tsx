import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RiskStepUpCard } from "@/features/risk/components/risk-step-up-card";
import type { usePayToken } from "../use-pay-token";

export function PayChallengeCard({
  ws,
}: {
  ws: ReturnType<typeof usePayToken>;
}): React.JSX.Element {
  const { t, flow, risk } = ws;
  if (risk.challengeId) {
    return (
      <RiskStepUpCard
        model={risk.challenge}
        demoCode={risk.demoCode}
        onContinue={flow.completeChallenge}
        onCancel={flow.cancelChallenge}
        resumePending={flow.pending}
      />
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("challenge.title")}</CardTitle>
        <CardDescription>{t("challenge.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-2">
        <Button disabled={flow.pending} isLoading={flow.pending} onPress={flow.completeChallenge}>
          {t("challenge.continue")}
        </Button>
        <Button variant="outline" disabled={flow.pending} onPress={flow.cancelChallenge}>
          {t("challenge.cancel")}
        </Button>
      </CardContent>
    </Card>
  );
}
