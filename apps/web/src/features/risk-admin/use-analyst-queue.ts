"use client";

import * as React from "react";
import { useLocale } from "next-intl";
import { useAppForm } from "@/components/ui/form";
import { useAnalystQueueActions } from "./mutations";
import {
  resolveRiskError,
  useAnalystDecisionsQuery,
  useAnalystQueueQuery,
  type AnalystQueueFilters,
} from "./queries";
import { analystDispositionFormSchema, type AnalystDispositionFormValues } from "./schema";
import { useRiskTranslations } from "./use-risk-translations";
import type { AnalystDisposition } from "./types";

/** C1 analyst queue workflow: filters, selection, claim and disposition. */
export function useAnalystQueue() {
  const translate = useRiskTranslations();
  const locale = useLocale();
  const [filters, setFilters] = React.useState<AnalystQueueFilters>({});
  const query = useAnalystQueueQuery(filters);
  const actions = useAnalystQueueActions();
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const decisions = useAnalystDecisionsQuery(selectedId);

  const items = query.data?.items ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const busy = actions.pending;

  const defaultValues: AnalystDispositionFormValues = {
    disposition: "confirmed_fraud",
    reasonCodes: "",
    notes: "",
    simulated: false,
  };
  const form = useAppForm({
    defaultValues,
    validators: { onSubmit: analystDispositionFormSchema() },
    onSubmit: async ({ value }) => {
      if (!selectedId) return;
      const ok = await actions.dispose({
        queueId: selectedId,
        disposition: value.disposition,
        reasonCodes: parseCodes(value.reasonCodes),
        notes: value.notes || undefined,
        simulated: value.simulated,
      });
      if (ok) form.reset();
    },
  });

  async function claim(): Promise<void> {
    if (!selectedId) return;
    await actions.claim({ queueId: selectedId });
  }

  async function release(): Promise<void> {
    if (!selectedId) return;
    await actions.release({ queueId: selectedId });
  }

  async function escalate(): Promise<void> {
    if (!selectedId) return;
    await actions.escalate({
      queueId: selectedId,
      notes: form.getFieldValue("notes") || undefined,
      reasonCodes: parseCodes(form.getFieldValue("reasonCodes")),
    });
  }

  async function reopen(): Promise<void> {
    if (!selectedId) return;
    await actions.reopen({ queueId: selectedId });
  }

  async function override(disposition: AnalystDisposition): Promise<void> {
    if (!selectedId) return;
    await actions.override({
      queueId: selectedId,
      disposition,
      notes: form.getFieldValue("notes") || undefined,
    });
  }

  return {
    translate,
    locale,
    items,
    filters,
    setFilters,
    isLoading: query.isPending,
    loadErrorText: query.error
      ? (resolveRiskError(query.error) ?? translate("queue.errorTitle"))
      : null,
    retry: () => {
      void query.refetch();
    },
    selected,
    selectItem: (queueId: string | null) => {
      actions.resetError();
      setSelectedId(queueId);
    },
    decisions: decisions.data?.items ?? [],
    decisionsLoading: decisions.isPending,
    form,
    busy,
    actionErrorText: actions.error
      ? (resolveRiskError(actions.error) ?? translate("queue.actionErrorTitle"))
      : null,
    claim,
    release,
    escalate,
    reopen,
    override,
  };
}

function parseCodes(raw: string): string[] | undefined {
  const codes = raw
    .split(",")
    .map((code) => code.trim())
    .filter(Boolean);
  return codes.length > 0 ? codes : undefined;
}

export type AnalystQueueViewProps = ReturnType<typeof useAnalystQueue>;
