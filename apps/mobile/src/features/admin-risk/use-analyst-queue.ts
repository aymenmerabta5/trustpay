import { useState } from "react";
import { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { usePlatformI18n } from "@/lib/i18n";
import { riskErrorMessage, useAnalystQueueQuery, useFraudMetricsQuery } from "./queries";
import type { AnalystQueueItem, AnalystQueueStatus } from "./types";

/** Analyst queue workflow: status filter, selection and queue metrics. */
export function useAnalystQueue() {
  const t = useAdminNativeT();
  const { locale } = usePlatformI18n();
  const [status, setStatus] = useState<AnalystQueueStatus | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const queue = useAnalystQueueQuery(status);
  const metrics = useFraudMetricsQuery(30);

  function changeStatus(next: AnalystQueueStatus | null): void {
    setStatus(next);
    setSelectedId(null);
  }

  function selectItem(item: AnalystQueueItem | null): void {
    setSelectedId(item?.id ?? null);
  }

  return {
    t,
    locale,
    status,
    changeStatus,
    items: queue.data?.items ?? [],
    queueLoading: queue.isPending,
    queueErrorText: riskErrorMessage(queue.error, t("analystQueue.errorTitle")),
    retryQueue: () => {
      void queue.refetch();
    },
    selectedId,
    selectItem,
    metrics: metrics.data ?? null,
    metricsLoading: metrics.isPending,
    metricsErrorText: riskErrorMessage(metrics.error, t("analystQueue.metricsErrorTitle")),
    retryMetrics: () => {
      void metrics.refetch();
    },
  };
}

export type AnalystQueueModel = ReturnType<typeof useAnalystQueue>;
