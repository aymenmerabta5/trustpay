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

// --- C1 QR fraud detection ---

export interface AnalystQueueFilters {
  status?: "pending" | "in_review" | "decided" | "escalated" | "expired";
  disposition?: "confirmed_fraud" | "legitimate" | "escalated";
  source?: "analyst" | "simulated" | "imported_external";
}

export function analystQueueQueryOptions(filters: AnalystQueueFilters = {}) {
  return orpc.payments.risk.listAnalystQueue.queryOptions({
    input: { limit: 50, ...filters },
  });
}

export function analystQueueQueryKey() {
  return orpc.payments.risk.listAnalystQueue.key({ type: "query" });
}

export function useAnalystQueueQuery(filters: AnalystQueueFilters = {}) {
  return useQuery({ ...analystQueueQueryOptions(filters), placeholderData: (prev) => prev });
}

export function fraudMetricsQueryOptions(days = 30) {
  return orpc.payments.risk.getFraudMetrics.queryOptions({ input: { days } });
}

export function fraudMetricsQueryKey() {
  return orpc.payments.risk.getFraudMetrics.key({ type: "query" });
}

export function useFraudMetricsQuery(days = 30) {
  return useQuery(fraudMetricsQueryOptions(days));
}

export function disputeMetricsQueryOptions(days = 30) {
  return orpc.payments.disputes.getDisputeMetrics.queryOptions({ input: { days } });
}

export function disputeMetricsQueryKey() {
  return orpc.payments.disputes.getDisputeMetrics.key({ type: "query" });
}

export function useDisputeMetricsQuery(days = 30) {
  return useQuery(disputeMetricsQueryOptions(days));
}

export function analystDecisionsQueryOptions(queueId: string | null) {
  return orpc.payments.risk.listAnalystDecisions.queryOptions({
    input: { limit: 50, ...(queueId ? { queueId } : {}) },
  });
}

export function analystDecisionsQueryKey(queueId: string | null) {
  return orpc.payments.risk.listAnalystDecisions.key({
    type: "query",
    input: { queueId: queueId ?? undefined },
  });
}

export function useAnalystDecisionsQuery(queueId: string | null) {
  return useQuery({
    ...analystDecisionsQueryOptions(queueId),
    enabled: queueId !== null,
  });
}

// --- Monitoring, champion/challenger, provenance ---

export function monitoringOverviewQueryOptions() {
  return orpc.payments.risk.getRiskMonitoringOverview.queryOptions({ input: {} });
}

export function monitoringOverviewQueryKey() {
  return orpc.payments.risk.getRiskMonitoringOverview.key({ type: "query" });
}

export function useRiskMonitoringOverviewQuery() {
  return useQuery(monitoringOverviewQueryOptions());
}

export function fraudModelsQueryOptions() {
  return orpc.payments.risk.listFraudModels.queryOptions({ input: {} });
}

export function fraudModelsQueryKey() {
  return orpc.payments.risk.listFraudModels.key({ type: "query" });
}

export function useFraudModelsQuery() {
  return useQuery(fraudModelsQueryOptions());
}

export function resolveRiskError(error: unknown): string | null {
  if (!error) return null;
  return resolveRpcError(error)?.message ?? null;
}
