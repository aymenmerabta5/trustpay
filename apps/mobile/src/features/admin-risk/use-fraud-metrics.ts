"use client";
import { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { riskErrorMessage, useFraudMetricsQuery } from "./queries";

/** Benchmark and queue metrics for the fraud console. */
export function useFraudMetrics(days = 30) {
  const t = useAdminNativeT();
  const query = useFraudMetricsQuery(days);
  return {
    t,
    metrics: query.data ?? null,
    isLoading: query.isPending,
    errorText: riskErrorMessage(query.error, t("fraudMetrics.errorTitle")),
    retry: () => {
      void query.refetch();
    },
  };
}

export type FraudMetricsModel = ReturnType<typeof useFraudMetrics>;
