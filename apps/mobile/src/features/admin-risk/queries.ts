import { useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import type { AnalystQueueFilters, AnalystQueueStatus } from "./types";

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

// --- QR fraud analyst queue: list, case detail, decision log and metrics ---

export function analystQueueQueryKey() {
  return orpc.payments.risk.listAnalystQueue.key({ type: "query" });
}

export function analystItemQueryKey() {
  return orpc.payments.risk.getAnalystQueueItem.key({ type: "query" });
}

export function analystDecisionsQueryKey() {
  return orpc.payments.risk.listAnalystDecisions.key({ type: "query" });
}

export function fraudMetricsQueryKey() {
  return orpc.payments.risk.getFraudMetrics.key({ type: "query" });
}

function toAnalystQueueFilters(
  input: AnalystQueueFilters | AnalystQueueStatus | null | undefined,
): AnalystQueueFilters {
  if (!input) return {};
  return typeof input === "string" ? { status: input } : input;
}

export function useAnalystQueueQuery(input: AnalystQueueFilters | AnalystQueueStatus | null = {}) {
  const filters = toAnalystQueueFilters(input);
  return useQuery({
    ...orpc.payments.risk.listAnalystQueue.queryOptions({ input: { limit: 50, ...filters } }),
    placeholderData: (previous) => previous,
  });
}

export function useAnalystQueueItemQuery(queueId: string | null) {
  return useQuery(
    orpc.payments.risk.getAnalystQueueItem.queryOptions({
      input: { queueId: queueId ?? "" },
      enabled: queueId !== null,
    }),
  );
}

export function useAnalystDecisionsQuery(queueId: string | null) {
  return useQuery({
    ...orpc.payments.risk.listAnalystDecisions.queryOptions({
      input: { limit: 50, ...(queueId ? { queueId } : {}) },
    }),
    enabled: queueId !== null,
  });
}

export function useFraudMetricsQuery(days = 30) {
  return useQuery(orpc.payments.risk.getFraudMetrics.queryOptions({ input: { days } }));
}

/** Invalidate every analyst-queue view after a lifecycle action. */
export function useInvalidateAnalystQueue(): () => Promise<void> {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: analystQueueQueryKey() }),
      client.invalidateQueries({ queryKey: analystItemQueryKey() }),
      client.invalidateQueries({ queryKey: analystDecisionsQueryKey() }),
      client.invalidateQueries({ queryKey: fraudMetricsQueryKey() }),
    ]);
  };
}
