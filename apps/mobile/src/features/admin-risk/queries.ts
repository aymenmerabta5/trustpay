import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

export function fraudQueueQueryKey() {
  return orpc.payments.risk.listFraudQueue.key({ type: "query" });
}

export function riskRulesQueryKey() {
  return orpc.payments.risk.listRules.key({ type: "query" });
}

export function blacklistQueryKey() {
  return orpc.payments.risk.listBlacklist.key({ type: "query" });
}

export function useFraudQueueQuery() {
  return useQuery(orpc.payments.risk.listFraudQueue.queryOptions({ input: { limit: 50 } }));
}

export function useRiskRulesQuery() {
  return useQuery(orpc.payments.risk.listRules.queryOptions({ input: { limit: 100 } }));
}

export function useBlacklistQuery() {
  return useQuery(orpc.payments.risk.listBlacklist.queryOptions({ input: {} }));
}

export function useFraudAnalyticsQuery(days = 30) {
  return useQuery(orpc.payments.risk.getAnalytics.queryOptions({ input: { days } }));
}

export function riskErrorMessage(error: unknown, fallback: string): string | null {
  if (!error) return null;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
