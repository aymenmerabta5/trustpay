import { useState } from "react";
import { useAdminOverviewQuery } from "./queries";
import type { AdminRange } from "./model";

export function useAdminMetrics() {
  const [days, setDays] = useState<AdminRange>(30);
  const [currency, setCurrency] = useState<string | undefined>(undefined);
  const query = useAdminOverviewQuery({ days, currency });
  const data = query.data;
  return {
    data,
    pending: query.isPending,
    fetching: query.isFetching,
    error: query.error,
    /** An error while the previous overview is still shown (stale data). */
    staleError: Boolean(query.error && data),
    days,
    setDays,
    currency: currency ?? data?.currency ?? "DZD",
    setCurrency,
    currencies: data?.currencies.map((row) => row.currency) ?? [],
    payments: data?.series.reduce((sum, point) => sum + point.payments, 0) ?? 0,
    generatedAt: data?.generatedAt ?? null,
    retry: () => {
      void query.refetch();
    },
  };
}

export type AdminMetricsModel = ReturnType<typeof useAdminMetrics>;
