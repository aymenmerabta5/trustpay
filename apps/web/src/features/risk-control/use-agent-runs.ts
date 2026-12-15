"use client";

import * as React from "react";
import { runStatusTone } from "./model";
import {
  resolveRiskControlError,
  useRiskRunDetailQuery,
  useRiskRunsQuery,
  type RiskRunFilters,
} from "./queries";
import { useRiskControlTranslations } from "./translations";

/**
 * Agents read model: the filtered run list, one selected run detail and the
 * loading/error projections the views render. Commands (cancel, investigate,
 * sweep) live in `use-agent-run-commands.ts`; `screen.tsx` composes both into
 * `AgentRunViewProps`.
 */
export function useAgentRuns() {
  const translate = useRiskControlTranslations();
  const [filters, setFilters] = React.useState<RiskRunFilters>({});
  const [selectedRunId, setSelectedRunId] = React.useState<string | null>(null);
  const runsQuery = useRiskRunsQuery(filters);
  const detailQuery = useRiskRunDetailQuery(selectedRunId);

  const runs = runsQuery.data?.items ?? [];
  const selectedRun = detailQuery.data?.run ?? runs.find((run) => run.id === selectedRunId) ?? null;

  return {
    filters,
    setFilters,
    runs,
    selectedRun,
    selectedRunId,
    selectRun: (runId: string | null) => setSelectedRunId(runId),
    steps: detailQuery.data?.steps ?? [],
    actions: detailQuery.data?.actions ?? [],
    statusToneOf: runStatusTone,
    runsLoading: runsQuery.isPending,
    runsErrorText: runsQuery.error
      ? (resolveRiskControlError(runsQuery.error) ?? translate("runs.errorTitle"))
      : null,
    retryRuns: () => {
      void runsQuery.refetch();
    },
    detailLoading: detailQuery.isPending,
    detailErrorText: detailQuery.error
      ? (resolveRiskControlError(detailQuery.error) ?? translate("runs.errorTitle"))
      : null,
  };
}
