"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppForm } from "@/components/ui/form";
import { normalizeIsoInstant, runStatusTone, tier3ScopeFromForm } from "./model";
import {
  useCancelRunMutation,
  useRequestTier2Mutation,
  useStartTier3SweepMutation,
} from "./mutations";
import {
  resolveRiskControlError,
  runDetailQueryOptions,
  runsQueryOptions,
  type RiskRunFilters,
} from "./queries";
import {
  cancelRunFormSchema,
  tier3SweepFormSchema,
  type CancelRunFormValues,
  type Tier3SweepFormValues,
} from "./schema";
import { useRiskControlTranslations } from "./translations";

/**
 * Agents workflow: filtered runs, one selected run detail, cancellation,
 * manual Tier 2 investigation and the Tier 3 sweep form. Renders nothing.
 */
export function useAgentRun() {
  const translate = useRiskControlTranslations();
  const [filters, setFilters] = React.useState<RiskRunFilters>({});
  const runsQuery = useQuery(runsQueryOptions(filters));
  const [selectedRunId, setSelectedRunId] = React.useState<string | null>(null);
  const detailQuery = useQuery({
    ...runDetailQueryOptions(selectedRunId ?? ""),
    enabled: selectedRunId !== null,
  });
  const cancel = useCancelRunMutation();
  const requestTier2 = useRequestTier2Mutation();
  const sweep = useStartTier3SweepMutation();

  const runs = runsQuery.data?.items ?? [];
  const selectedRun = detailQuery.data?.run ?? runs.find((run) => run.id === selectedRunId) ?? null;

  const cancelDefaults: CancelRunFormValues = { reason: "" };
  const cancelForm = useAppForm({
    defaultValues: cancelDefaults,
    validators: { onSubmit: cancelRunFormSchema(translate) },
    onSubmit: async ({ value }) => {
      if (!selectedRunId) return;
      const ok = await cancel.run({ runId: selectedRunId, reason: value.reason });
      if (ok) cancelForm.reset();
    },
  });

  const sweepDefaults: Tier3SweepFormValues = {
    windowStart: "",
    windowEnd: "",
    entityType: "",
    status: "",
    reason: "",
  };
  const sweepForm = useAppForm({
    defaultValues: sweepDefaults,
    validators: { onSubmit: tier3SweepFormSchema(translate) },
    onSubmit: async ({ value }) => {
      const windowStart = normalizeIsoInstant(value.windowStart);
      const windowEnd = normalizeIsoInstant(value.windowEnd);
      if (!windowStart || !windowEnd) return;
      // The sweep contract has no reason field; the form keeps the operator
      // confirmation while the normalized scope carries the filters.
      const ok = await sweep.run({
        scope: tier3ScopeFromForm(value),
        windowStart,
        windowEnd,
      });
      if (ok) sweepForm.reset();
    },
  });

  async function investigate(queueId: string, reason?: string): Promise<boolean> {
    requestTier2.resetError();
    return requestTier2.run({ queueId, ...(reason ? { reason } : {}) });
  }

  const mutationError = cancel.error ?? sweep.error ?? requestTier2.error ?? null;

  return {
    translate,
    filters,
    setFilters,
    runs,
    selectedRun,
    selectedRunId,
    selectRun: (runId: string | null) => {
      cancel.resetError();
      setSelectedRunId(runId);
    },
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
    cancelForm,
    sweepForm,
    pending: cancel.pending || sweep.pending || requestTier2.pending,
    mutationErrorText: mutationError
      ? (resolveRiskControlError(mutationError) ?? translate("errors.actionTitle"))
      : null,
    resetMutationError: () => {
      cancel.resetError();
      sweep.resetError();
      requestTier2.resetError();
    },
    investigate,
    requestedRun: requestTier2.data,
    sweptRun: sweep.data,
  };
}

export type AgentRunViewProps = ReturnType<typeof useAgentRun>;
