"use client";

import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import { resolveRpcError } from "@/lib/query-client";

/** Remote reads for the risk-admin screens (payments.risk procedures). */

export function fraudQueueQueryOptions() {
  return orpc.payments.risk.listFraudQueue.queryOptions({
    input: { limit: 50 },
  });
}

export function fraudQueueQueryKey() {
  return orpc.payments.risk.listFraudQueue.key({ type: "query" });
}

export function useFraudQueueQuery() {
  return useQuery(fraudQueueQueryOptions());
}

export function riskRulesQueryOptions() {
  return orpc.payments.risk.listRules.queryOptions({
    input: { limit: 100 },
  });
}

export function riskRulesQueryKey() {
  return orpc.payments.risk.listRules.key({ type: "query" });
}

export function useRiskRulesQuery() {
  return useQuery(riskRulesQueryOptions());
}

export function blacklistQueryOptions() {
  return orpc.payments.risk.listBlacklist.queryOptions({
    input: {},
  });
}

export function blacklistQueryKey() {
  return orpc.payments.risk.listBlacklist.key({ type: "query" });
}

export function useBlacklistQuery() {
  return useQuery(blacklistQueryOptions());
}

export function riskAnalyticsQueryOptions(days = 30) {
  return orpc.payments.risk.getAnalytics.queryOptions({
    input: { days },
  });
}

export function useRiskAnalyticsQuery(days = 30) {
  return useQuery(riskAnalyticsQueryOptions(days));
}

export function resolveRiskError(error: unknown): string | null {
  if (!error) return null;
  return resolveRpcError(error)?.message ?? null;
}
