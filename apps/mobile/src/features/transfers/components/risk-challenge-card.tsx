"use client";

import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * Step-up (risk challenge) shell shared by send, request and request-token
 * flows. The actual OTP screen is owned by the risk slice; this card just
 * resumes the payment with `stepUpCompleted` once verification succeeds.
 */
export function RiskChallengeCard({
  open,
  pending,
  t,
  onContinue,
  onCancel,
}: {
  open: boolean;
  pending: boolean;
  t: (key: string) => string;
  onContinue(): void;
  onCancel(): void;
}): React.JSX.Element | null {
  if (!open) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("challenge.title")}</CardTitle>
        <CardDescription>{t("challenge.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-2">
        <Button disabled={pending} isLoading={pending} onPress={onContinue}>
          {t("challenge.continue")}
        </Button>
        <Button variant="outline" disabled={pending} onPress={onCancel}>
          {t("challenge.cancel")}
        </Button>
      </CardContent>
    </Card>
  );
}
