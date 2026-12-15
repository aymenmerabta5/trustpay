"use client";

import { useAppForm } from "@/components/ui/form";
import { normalizeIsoInstant, tier3ScopeFromForm } from "./model";
import {
  useCancelRunMutation,
  useRequestTier2Mutation,
  useStartTier3SweepMutation,
} from "./mutations";
import { resolveRiskControlError } from "./queries";
import {
  cancelRunFormSchema,
  tier3SweepFormSchema,
  type CancelRunFormValues,
  type Tier3SweepFormValues,
} from "./schema";
import { useRiskControlTranslations } from "./translations";

/**
 * Agents commands for the run selected by `useAgentRuns`: cancellation, the
 * manual Tier 2 investigation and the Tier 3 sweep form. Every mutation owns
 * its pending/error state; the server stays authoritative.
 */
export function useAgentRunCommands(selectedRunId: string | null) {
  const translate = useRiskControlTranslations();
  const cancel = useCancelRunMutation();
  const requestTier2 = useRequestTier2Mutation();
  const sweep = useStartTier3SweepMutation();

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
