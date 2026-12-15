import type * as React from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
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
  if (risk.failed) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("challenge.title")}</CardTitle>
          <CardDescription>{t("challenge.description")}</CardDescription>
        </CardHeader>
        <CardContent className="gap-2">
          <Alert variant="destructive" accessibilityRole="alert">
            <AlertDescription>{risk.challenge.translate("challenge.loadError")}</AlertDescription>
          </Alert>
          <Button onPress={risk.retry}>{risk.challenge.translate("challenge.retry")}</Button>
          <Button variant="outline" onPress={flow.cancelChallenge}>
            {t("challenge.cancel")}
          </Button>
        </CardContent>
      </Card>
    );
  }
  // The step-up intent is being created; there is nothing safe to resume yet.
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("challenge.title")}</CardTitle>
        <CardDescription>{t("challenge.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Skeleton className="h-24 w-full" />
      </CardContent>
    </Card>
  );
}
