import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import { formatDzdMajor } from "../model";
import type { ScoredPayment } from "../types";
import { FraudCostBreakdown } from "./fraud-cost-breakdown";
import { FraudCustomerSafety } from "./fraud-customer-safety";
import { FraudDecisionSummary } from "./fraud-decision-summary";
import { FraudQrVerification } from "./fraud-qr-verification";

/** Explained approve / review / block result with the cost-sensitive action. */
export function FraudDecisionCard({
  t,
  locale,
  result,
  pending,
  errorText,
}: {
  t: AdminNativeTranslate;
  locale: string;
  result: ScoredPayment | null;
  pending: boolean;
  errorText: string | null;
}): React.JSX.Element {
  const loss = result?.expectedLoss ?? null;
  const qr = result?.qrVerification ?? null;
  const safetyParams: Record<string, string | number> = {};
  const qrMerchant = qr?.merchantName?.trim();
  if (qrMerchant) safetyParams.merchant = qrMerchant;
  if (qr?.boundAmountDzd !== null && qr?.boundAmountDzd !== undefined) {
    safetyParams.amount = formatDzdMajor(qr.boundAmountDzd, locale);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("scorer.resultTitle")}</CardTitle>
        {result ? (
          <CardDescription>
            {result.modelName} · {result.modelVersion}
          </CardDescription>
        ) : null}
      </CardHeader>
      <CardContent className="gap-4">
        {errorText ? (
          <Text accessibilityRole="alert" className="text-sm text-destructive">
            {errorText}
          </Text>
        ) : null}
        {!result ? (
          <Text className="text-sm text-muted-foreground">
            {pending ? t("common.loading") : t("scorer.empty")}
          </Text>
        ) : (
          <>
            <FraudDecisionSummary t={t} locale={locale} result={result} />
            {qr ? <FraudQrVerification t={t} locale={locale} qr={qr} /> : null}
            {loss ? (
              <FraudCostBreakdown t={t} locale={locale} loss={loss} action={result.action} />
            ) : null}

            <View className="gap-2">
              <Text className="text-xs font-medium text-muted-foreground">
                {t("scorer.reasonsTitle")}
              </Text>
              {result.reasonCodes.map((reason, index) => (
                <View
                  key={`${reason.code}-${index}`}
                  className="gap-1 rounded-md border border-border p-2.5"
                >
                  <View className="flex-row flex-wrap items-center gap-2">
                    <Badge variant="outline">{reason.code}</Badge>
                    <Text className="text-sm font-medium">{reason.label}</Text>
                  </View>
                  <Text className="text-sm text-muted-foreground">{reason.detail}</Text>
                </View>
              ))}
            </View>

            <FraudCustomerSafety
              t={t}
              locale={locale}
              reasonCodes={result.reasonCodes}
              params={safetyParams}
            />

            <Text className="text-xs text-muted-foreground">{t("scorer.candidateNote")}</Text>
          </>
        )}
      </CardContent>
    </Card>
  );
}
