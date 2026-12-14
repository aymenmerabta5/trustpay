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
    days,
    setDays,
    currency: currency ?? data?.currency ?? "USD",
    setCurrency,
    currencies: data?.currencies.map((row) => row.currency) ?? [],
    payments: data?.series.reduce((sum, point) => sum + point.payments, 0) ?? 0,
    retry: () => {
      void query.refetch();
    },
  };
}

export type AdminMetricsModel = ReturnType<typeof useAdminMetrics>;
