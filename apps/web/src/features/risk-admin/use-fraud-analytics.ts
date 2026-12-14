"use client";

import { resolveRiskError, useRiskAnalyticsQuery } from "./queries";
import { useRiskTranslations } from "./use-risk-translations";

/** Fraud analytics strip: 30-day decision trend and queue counters. */
export function useFraudAnalytics() {
  const translate = useRiskTranslations();
  const query = useRiskAnalyticsQuery(30);
  return {
    translate,
    data: query.data,
    pending: query.isPending,
    errorText: query.error
      ? (resolveRiskError(query.error) ?? translate("fraud.errorTitle"))
      : null,
  };
}

export type FraudAnalyticsModel = ReturnType<typeof useFraudAnalytics>;
