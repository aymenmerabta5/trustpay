"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { orpc, orpcClient } from "@/lib/orpc";

export interface AdminOverviewInput {
  days: number;
  currency?: string;
}

export async function fetchAdminOverview(input: AdminOverviewInput) {
  return await orpcClient.payments.admin.getOverview({
    days: input.days,
    currency: input.currency,
  });
}

export type AdminOverview = Awaited<ReturnType<typeof fetchAdminOverview>>;
export type AdminOverviewCurrencyBook = AdminOverview["currencies"][number];

export function adminOverviewQueryOptions(input: AdminOverviewInput) {
  return orpc.payments.admin.getOverview.queryOptions({
    input: { days: input.days, currency: input.currency },
  });
}

export function useAdminOverviewQuery(input: AdminOverviewInput) {
  return useQuery({
    ...adminOverviewQueryOptions(input),
    placeholderData: keepPreviousData,
  });
}
