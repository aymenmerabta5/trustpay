"use client";

import { useLocale } from "next-intl";
import { resolveRiskError, useFraudMetricsQuery } from "./queries";
import { useRiskTranslations } from "./use-risk-translations";

/** Benchmark + queue metrics for the C1 fraud console. */
export function useFraudMetrics(days = 30) {
  const translate = useRiskTranslations();
  const locale = useLocale();
  const query = useFraudMetricsQuery(days);
  return {
    translate,
    locale,
    metrics: query.data ?? null,
    isLoading: query.isPending,
    errorText: query.error
      ? (resolveRiskError(query.error) ?? translate("metrics.errorTitle"))
      : null,
    retry: () => {
      void query.refetch();
    },
  };
}

export type FraudMetricsViewProps = ReturnType<typeof useFraudMetrics>;
