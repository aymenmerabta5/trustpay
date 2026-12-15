"use client";

import * as React from "react";
import { useAdminOverviewQuery } from "./queries";
import type { AdminRange } from "./model";

/** /admin/metrics composition model: period, currency and overview query. */
export function useAdminOverview() {
  const [days, setDays] = React.useState<AdminRange>(30);
  const [currency, setCurrency] = React.useState<string | undefined>(undefined);
  const query = useAdminOverviewQuery({ days, currency });

  return {
    data: query.data,
    pending: query.isPending,
    fetching: query.isFetching,
    error: query.error,
    days,
    setDays,
    currency: currency ?? query.data?.currency ?? "DZD",
    setCurrency,
    retry: () => {
      void query.refetch();
    },
  };
}

export type AdminOverviewModel = ReturnType<typeof useAdminOverview>;
