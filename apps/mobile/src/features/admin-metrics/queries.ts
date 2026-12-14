import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { orpc, type ApiClient } from "@/lib/orpc";

export interface AdminOverviewInput {
  days: number;
  currency?: string;
}

export type AdminOverview = Awaited<ReturnType<ApiClient["payments"]["admin"]["getOverview"]>>;
export type AdminOverviewCurrencyBook = AdminOverview["currencies"][number];

export function useAdminOverviewQuery(input: AdminOverviewInput) {
  return useQuery({
    ...orpc.payments.admin.getOverview.queryOptions({
      input: { days: input.days, ...(input.currency ? { currency: input.currency } : {}) },
    }),
    placeholderData: keepPreviousData,
  });
}

export function useAuditLogsQuery() {
  return useQuery(orpc.payments.admin.listAuditLogs.queryOptions({ input: { limit: 50 } }));
}
