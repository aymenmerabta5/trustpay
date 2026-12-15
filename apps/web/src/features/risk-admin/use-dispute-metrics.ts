"use client";

import { useLocale } from "next-intl";
import { resolveRiskError, useDisputeMetricsQuery } from "./queries";
import { useRiskTranslations } from "./use-risk-translations";

/** Buyer-protection dispute KPIs for the metrics tab (30-day window). */
export function useDisputeMetrics(days = 30) {
  const translate = useRiskTranslations();
  const locale = useLocale();
  const query = useDisputeMetricsQuery(days);
  return {
    translate,
    locale,
    metrics: query.data ?? null,
    isLoading: query.isPending,
    errorText: query.error
      ? (resolveRiskError(query.error) ?? translate("disputes.errorTitle"))
      : null,
    retry: () => {
      void query.refetch();
    },
  };
}

export type DisputeMetricsViewProps = ReturnType<typeof useDisputeMetrics>;
