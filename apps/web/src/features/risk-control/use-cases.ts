"use client";

import * as React from "react";
import { useAppForm } from "@/components/ui/form";
import { parseReasonCodes, type CaseCapabilities } from "./model";
import { useAnalystQueueActions, useRequestTier2Mutation } from "./mutations";
import { resolveRiskControlError, useAnalystDecisionsQuery, useAnalystQueueQuery } from "./queries";
import { caseDispositionFormSchema, type CaseDispositionFormValues } from "./schema";
import { useRiskControlTranslations } from "./translations";
import type { AnalystQueueFilters, AnalystQueueItem } from "./types";

/**
 * Cases workspace, read half: the queue filters, the page and the selected
 * transaction. It owns remote reads only; commands live in `useCaseCommands`
 * so each workflow contract stays focused.
 */
export function useCaseQueue() {
  const translate = useRiskControlTranslations();
  const [filters, setFiltersState] = React.useState<AnalystQueueFilters>({});
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const query = useAnalystQueueQuery(filters);
  const items = query.data?.items ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? null;

  return {
    filters,
    setFilters: (next: AnalystQueueFilters) => {
      setSelectedId(null);
      setFiltersState(next);
    },
    items,
    isLoading: query.isPending,
    loadErrorText: query.error
      ? (resolveRiskControlError(query.error) ?? translate("cases.errorTitle"))
      : null,
    retry: () => {
      void query.refetch();
    },
    selected,
    selectItem: (queueId: string | null) => setSelectedId(queueId),
  };
}

/**
 * Cases workspace, write half: the disposition form, lifecycle commands,
 * admin override, Tier 2 request and the selected case's decision log. Every
 * command owns its pending/error state; the server stays authoritative.
 */
export function useCaseCommands({
  selected,
  capabilities,
}: {
  selected: AnalystQueueItem | null;
  capabilities: CaseCapabilities;
}) {
  const translate = useRiskControlTranslations();
  const selectedId = selected?.id ?? null;
  const decisions = useAnalystDecisionsQuery(selectedId, capabilities.canReadDecisionLog);
  const actions = useAnalystQueueActions();
  const tier2 = useRequestTier2Mutation();

  const defaultValues: CaseDispositionFormValues = {
    disposition: "confirmed_fraud",
    reasonCodes: "",
    notes: "",
  };
  const form = useAppForm({
    defaultValues,
    validators: { onSubmit: caseDispositionFormSchema() },
    onSubmit: async ({ value }) => {
      if (!selectedId) return;
      const ok = await actions.dispose({
        queueId: selectedId,
        disposition: value.disposition,
        reasonCodes: parseReasonCodes(value.reasonCodes),
        notes: value.notes || undefined,
      });
      if (ok) form.reset();
    },
  });

  const mutationError = actions.error ?? tier2.error ?? null;

  async function escalate(): Promise<void> {
    if (!selectedId) return;
    const reasonCodes = parseReasonCodes(form.getFieldValue("reasonCodes"));
    const notes = form.getFieldValue("notes");
    await actions.escalate({
      queueId: selectedId,
      ...(reasonCodes ? { reasonCodes } : {}),
      ...(notes ? { notes } : {}),
    });
  }

  async function reopen(): Promise<void> {
    if (!selectedId) return;
    const notes = form.getFieldValue("notes");
    await actions.reopen({ queueId: selectedId, ...(notes ? { notes } : {}) });
  }

  async function override(): Promise<void> {
    if (!selectedId) return;
    const reasonCodes = parseReasonCodes(form.getFieldValue("reasonCodes"));
    const notes = form.getFieldValue("notes");
    await actions.override({
      queueId: selectedId,
      disposition: form.getFieldValue("disposition"),
      ...(reasonCodes ? { reasonCodes } : {}),
      ...(notes ? { notes } : {}),
    });
  }

  return {
    decisions: decisions.data?.items ?? [],
    decisionsLoading: decisions.isPending,
    form,
    pending: actions.pending || tier2.pending,
    actionErrorText: mutationError
      ? (resolveRiskControlError(mutationError) ?? translate("cases.actionErrorTitle"))
      : null,
    clearError: () => {
      actions.resetError();
      tier2.resetError();
    },
    claim: async (): Promise<void> => {
      if (selectedId) await actions.claim({ queueId: selectedId });
    },
    release: async (): Promise<void> => {
      if (selectedId) await actions.release({ queueId: selectedId });
    },
    escalate,
    reopen,
    override,
    investigate: async (): Promise<void> => {
      if (selectedId) await tier2.run({ queueId: selectedId });
    },
    requestedRun: tier2.data,
  };
}

export type CaseQueueViewProps = ReturnType<typeof useCaseQueue>;
export type CaseCommandsViewProps = ReturnType<typeof useCaseCommands>;
